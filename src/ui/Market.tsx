/** 선수 프로필의 시장 가치: 예상 연봉, FA 총액 범위, 변동 요인, 시즌별 그래프, 유사 계약 사례 */
import { contractName } from '../engine/dealName';
import { useLayoutEffect, useRef, useState } from 'react';
import type { MarketPoint, Player } from '../engine/types';
import { ageOf, dealTotal, won } from '../engine/util';
import { isNative } from '../engine/foreign';
import { drivers, expectedSalary, faRange, PHASE, similar, yoy } from '../engine/market';
import { faLeft, faYears } from '../engine/value';
import { PLink, Team } from './parts';
import { useGame } from './store';

const pct = (r: number) => `${r > 0 ? '+' : ''}${Math.round(r * 100)}%`;
const eok = (v: number) => (v >= 100000 ? `${Math.round(v / 10000)}억` : v >= 10000 ? `${(v / 10000).toFixed(1).replace('.0', '')}억` : v ? `${Math.round(v).toLocaleString()}만` : '0');
const label = (m: MarketPoint) => `${m.y}년 ${PHASE[m.k]}`;

export function Market({ p }: { p: Player }) {
  const g = useGame(), r = yoy(g, p), [lo, hi] = faRange(g, p), why = drivers(g, p), like = similar(g, p), left = p.hadFa ? 0 : faLeft(p);
  if (!p.mv?.length) return null;
  return (
    <section className="mk" aria-label="시장 가치">
      <div className="mk-top">
        <div><span className="sub small">{isNative(p) ? '국내 시세로 본 연봉' : '현재 예상 연봉'}</span><b className="num">{won(expectedSalary(g, p))}</b></div>
        {!isNative(p) && <div><span className="sub small">국내 FA 계약 시 예상 총액 ({faYears(g, p)}년)</span><b className="num">{won(lo)} ~ {won(hi)}</b></div>}
        <div><span className="sub small">지난해 말 대비</span><b className={`num ${r ? (r > 0 ? 'good' : 'bad') : ''}`}>{r === null ? '기록 없음' : pct(r)}</b></div>
      </div>
      <Chart list={p.mv} />
      {!!why.length && <div className="mk-why"><span className="sub small">가치에 준 영향</span>{why.map((x) => <span key={x.name} className="tag"><b className={x.r > 0 ? 'good' : 'bad'}>{pct(x.r) === '0%' ? (x.r > 0 ? '+1%' : '-1%') : pct(x.r)}</b> {x.name}</span>)}</div>}
      {!!like.length && <details><summary>비슷한 선수의 실제 계약</summary><div className="scroll"><table><thead><tr><th>선수</th><th>소속</th><th className="r">나이</th><th className="r">OVR</th><th>계약</th></tr></thead><tbody>{like.map((x) => { const c = x.contract!, n = c.endYear - c.startYear + 1; return (
        <tr key={x.id}><td><PLink p={x} /> <span className="sub small">{x.pos}</span></td><td><Team id={x.teamId} /></td><td className="r">{ageOf(g, x)}</td><td className="r">{x.ovr}</td><td>{contractName(c)}, {n > 1 ? `${n}년 총액 ${won(dealTotal(c, n))}` : `연봉 ${won(c.salary)}`}</td></tr>); })}</tbody></table></div></details>}
      <p className="sub small">시장이 매긴 추정치이며 실제 계약 금액이나 우리 수입이 아닙니다. 시즌 초, 중반, 종료 때 다시 평가합니다.{p.status === '프로' && left > 0 ? ` FA 자격까지 1군 ${left}시즌 남았습니다.` : ''}</p>
    </section>
  );
}

function Chart({ list }: { list: MarketPoint[] }) {
  const box = useRef<HTMLDivElement>(null), [w, setW] = useState(560), [at, setAt] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(260, el.clientWidth))); ro.observe(el); setW(Math.max(260, el.clientWidth));
    return () => ro.disconnect();
  }, []);
  const H = 158, L = 46, R = 14, T = 16, B = 24, max = Math.max(...list.map((m) => m.v)), raw = max / 3, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((v) => v * 3 >= max * 1.02) ?? raw, top = step * 3;
  // 가로축은 시간. 시즌 초, 중반, 종료를 한 해 안의 위치로 놓는다
  const time = (m: MarketPoint) => m.y + [0.25, 0.55, 0.88][m.k], t0 = time(list[0]), t1 = time(list.at(-1)!), span = Math.max(0.6, t1 - t0);
  const x = (m: MarketPoint) => (list.length === 1 ? (L + w - R) / 2 : L + 6 + ((time(m) - t0) / span) * (w - L - R - 12)), y = (v: number) => T + (1 - v / top) * (H - T - B);
  const cur = at === null ? list.length - 1 : Math.min(at, list.length - 1), m = list[cur];
  const move = (clientX: number, el: SVGSVGElement) => { const q = clientX - el.getBoundingClientRect().left; setAt(list.reduce((b, v, i) => (Math.abs(x(v) - q) < Math.abs(x(list[b]) - q) ? i : b), 0)); };
  const ends = list.filter((v, i) => i === list.length - 1 || list[i + 1].y !== v.y), gap = ends.length > 1 ? (w - L - R) / ends.length : w, every = Math.ceil(46 / gap);
  return (
    <figure ref={box}>
      <figcaption><span className="sub small">시즌별 예상 FA 총액</span><span className="small"><span className="sub">{label(m)}</span> <b className="num">{won(m.v)}</b></span></figcaption>
      <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} role="img" tabIndex={0} aria-label={`시장 가치 그래프. ${label(list[0])} ${won(list[0].v)}에서 ${label(list.at(-1)!)} ${won(list.at(-1)!.v)}`}
        onPointerMove={(e) => move(e.clientX, e.currentTarget)} onPointerDown={(e) => move(e.clientX, e.currentTarget)} onPointerLeave={() => setAt(null)}
        onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setAt(Math.max(0, Math.min(list.length - 1, cur + (e.key === 'ArrowLeft' ? -1 : 1)))); } }}>
        {[0, 1, 2, 3].map((i) => <g key={i}><line className="ax" x1={L} x2={w - R} y1={y(step * i)} y2={y(step * i)} /><text x={L - 7} y={y(step * i) + 4} textAnchor="end">{eok(step * i)}</text></g>)}
        {ends.map((v, i) => ((ends.length - 1 - i) % every ? null : <text key={v.y} x={Math.min(w - 16, x(v))} y={H - 6} textAnchor="middle">{v.y}</text>))}
        {at !== null && <line className="hair" x1={x(m)} x2={x(m)} y1={T} y2={H - B} />}
        <polyline points={list.map((v) => `${x(v)},${y(v.v)}`).join(' ')} />
        {list.map((v, i) => <circle key={`${v.y}${v.k}`} cx={x(v)} cy={y(v.v)} r={i === cur ? 5.5 : 4} />)}
      </svg>
      <details><summary>수치로 보기</summary><div className="mk-num">{[...list].reverse().map((v) => <span key={`${v.y}${v.k}`}><span className="sub">{label(v)}</span> <b className="num">{won(v.v)}</b></span>)}</div></details>
    </figure>
  );
}
