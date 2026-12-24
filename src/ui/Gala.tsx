/** 연말 시상식의 화면과 연출. 이미 정해진 수상 결과를 보여 주기만 하며, 저장 자료와 순위는 바꾸지 않는다 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type { GameState, Honor, SeasonSummary } from '../engine/types';
import { PRIZE_CUP } from '../engine/cabinet';
import { teamName } from '../engine/data/teams';
import { ORDER, PRIZES } from '../engine/gala';
import { lineText } from '../engine/stats';
import { Art, Cup, cupOf, type CupKind } from './Art';
import { AgencyLogo, RivalLogo } from './Brand';
import { Logo, Team } from './parts';
import { Portrait } from './Portrait';
import { play } from './sound';
import { useGame } from './store';

/** 발표 한 건. 선수의 상이면 pid와 team, 회사의 상이면 firm이 있다 */
export interface Prize { key: string; cup: CupKind; title: string; name: string; pid?: string; team?: string | null; firm?: string; line?: string; why: string; mine: boolean }
export const Firm = ({ id, name, size }: { id: string; name: string; size: number }) => { const g = useGame(); return id === 'me' ? <AgencyLogo a={g.agency} size={size} /> : <RivalLogo r={{ id, name, logo: g.rivals.find((r) => r.id === id)?.logo }} size={size} />; };

/** 회사의 상. 기존 발표 순서를 따른다 */
export const firmPrizes = (g: GameState, h: Honor): Prize[] => ORDER.flatMap((k) => { const w = h.win.find((x) => x.k === k); return w ? [{ key: k, cup: PRIZE_CUP[k], title: PRIZES[k].name, name: w.id === 'me' ? g.agency.name : w.name, firm: w.id, line: `${w.agent}, ${w.score.toFixed(1)}점`, why: PRIZES[k].how, mine: w.id === 'me' }] : []; });
/** 선수의 상. 성적은 그해 커리어 기록에서 가져온다 */
export const playerPrizes = (g: GameState, h: SeasonSummary): Prize[] => h.awards.flatMap((a, i) => {
  const cup = cupOf(a.name); if (!cup) return [];
  const p = g.players[a.playerId], c = p?.career.find((x) => x.year === h.year), line = c && (c.bat || c.pit) ? lineText(c.bat, c.pit) : '';
  return [{ key: `${i}`, cup, title: a.name, name: a.playerName, pid: a.playerId, team: a.teamId, line, why: line.includes(a.note) ? '' : a.note, mine: mineIn(g, h.year, a.playerId, a.name) }];
});
/** 그해 우리 소속으로 받은 상인지 */
const mineIn = (g: GameState, y: number, pid: string, name: string) => { const l = g.reports.find((r) => r.year === y)?.awards ?? (g.tally?.year === y ? g.tally.awards : undefined); return l ? l.some((x) => x.id === pid && x.t === name) : g.players[pid]?.agencyId === 'me'; };

const src = (f: string) => `${import.meta.env.BASE_URL}annual/${f}.webp`;
/** 행사 배너. 글씨는 왼쪽 어두운 여백에 놓고 트로피와 무대를 가리지 않는다 */
export function Hero({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  const g = useGame();
  return <section className="an-hero" style={{ '--co': g.agency.color ?? '#d9b566' } as CSSProperties}><img src={src('annual_event_main')} width={1672} height={941} alt="" decoding="async" /><div><span className="who1"><AgencyLogo a={g.agency} size={46} /><b>{g.agency.name}</b></span><h2>{title}</h2>{sub && <p>{sub}</p>}{children && <div className="row">{children}</div>}</div></section>;
}
export const Strip = ({ img }: { img: string }) => <Art src={`annual/${img}`} w={657} h={324} cls="an-strip" />;

/** 수상 카드 */
export function PrizeCard({ x }: { x: Prize }) {
  const g = useGame(), p = x.pid ? g.players[x.pid] : undefined;
  return <li className="prize" data-me={x.mine}><span className="prize-cup"><Cup kind={x.cup} h={108} /></span><div className="prize-txt"><small className="gold">{x.title}</small>
    <span className="who1">{p ? <Portrait p={p} size={48} /> : x.firm ? <Firm id={x.firm} name={x.name} size={44} /> : null}<b>{x.name}</b></span>
    {x.team && <Team id={x.team} />}{x.line && <span className="small">{x.line}</span>}{x.why && <span className="sub small">{x.why}</span>}</div></li>;
}

const STAY = 4300;
/** 시상식 창: 시작 화면, 부문별 발표, 수상 결과. 언제든 건너뛸 수 있다 */
export function Show({ title, sub, year, list, all, foot, done }: { title: string; sub: string; year: number; /** 하나씩 발표할 상 */ list: Prize[]; /** 결과 화면에 정리할 상 */ all: Prize[]; foot?: ReactNode; done: () => void }) {
  const g = useGame(), [at, setAt] = useState(() => (matchMedia('(prefers-reduced-motion: reduce)').matches || !list.length ? list.length : -1)), x = list[at], p = x?.pid ? g.players[x.pid] : undefined, end = at >= list.length;
  useEffect(() => { if (at < 0 || end) return; play(list[at].mine ? 'award' : 'tick'); const t = setTimeout(() => setAt((v) => v + 1), STAY); return () => clearTimeout(t); }, [at]); // eslint-disable-line react-hooks/exhaustive-deps
  const cups = all.filter((y) => y.cup !== 'glove'), nine = all.filter((y) => y.cup === 'glove');
  return <dialog ref={(d) => { if (d && !d.open) d.showModal(); }} className="lg-up show" style={{ '--co': g.agency.color ?? '#d9b566' } as CSSProperties} aria-label={title} onCancel={(e) => { e.preventDefault(); if (end) done(); else setAt(list.length); }}>
    {at < 0 ? <Hero title={title} sub={sub}><button className="btn pri big" autoFocus onClick={() => setAt(0)}>시상식 시작</button><button className="btn" onClick={() => setAt(list.length)}>결과 바로 보기</button></Hero>
      : !end ? <div className="show-stage" key={at} aria-live="polite"><img className="show-bg" src={src('annual_awards_stage')} alt="" /><i className="show-dim" />
        <div className="show-in"><p className="show-no num">{year} · {at + 1} / {list.length}</p><h2>{x.title}</h2><div className="show-row"><span className="show-cup"><Cup kind={x.cup} h={230} now /><i style={{ maskImage: `url(${import.meta.env.BASE_URL}trophy/${x.cup}.webp)`, WebkitMaskImage: `url(${import.meta.env.BASE_URL}trophy/${x.cup}.webp)` }} /></span>
          <div className="show-who" data-me={x.mine}>{p ? <Portrait p={p} size={132} /> : x.firm ? <Firm id={x.firm} name={x.name} size={112} /> : null}<b>{x.name}</b></div></div>
          <div className="show-facts">{x.team && <span className="who1"><Logo id={x.team} size={40} />{teamName(x.team)}</span>}{x.line && <b className="num">{x.line}</b>}{x.why && <span className="small">{x.why}</span>}</div></div>
        <div className="show-foot"><button className="btn" onClick={() => setAt(list.length)}>건너뛰기</button><button className="btn pri" autoFocus onClick={() => setAt(at + 1)}>{at + 1 < list.length ? '다음 부문' : '수상 결과'}</button></div></div>
        : <div className="show-end"><header><img src={src('annual_group_photo')} alt="" /><div><AgencyLogo a={g.agency} size={52} /><h2>{title}</h2></div></header>
          <div className="show-list"><ul className="prizes">{[...cups].reverse().map((y) => <PrizeCard key={y.key} x={y} />)}</ul>{!!nine.length && <div className="nine"><Cup kind="glove" h={96} now /><ul>{nine.map((a) => <li key={a.key} data-me={a.mine}><span>{a.title.slice(4)}</span><b>{a.name}</b></li>)}</ul></div>}{foot}</div>
          <div className="show-foot"><button className="btn pri big" autoFocus onClick={done}>확인</button></div></div>}
  </dialog>;
}
