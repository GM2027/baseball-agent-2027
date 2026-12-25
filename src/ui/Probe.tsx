/** POT 조사: 선수 화면의 조사 칸, 목록에 쓰는 조사 결과 */
import type { GameState, Player } from '../engine/types';
import { lookOf, PROBE, probeBlock, probeLeft, probeNext, probeText, probing, startProbe } from '../engine/probe';
import { fmtShort } from '../engine/util';
import { act, useGame } from './store';

/** 목록에 쓰는 짧은 표시 */
export function LookTag({ p }: { p: Player }) {
  const g = useGame(), l = lookOf(g, p);
  return l ? <span className={l.sure ? 'gold b num nw' : 'num nw'} title={l.note}>{l.text}{l.old && <span className="sub">?</span>}</span> : <span className="sub">{probing(g, p) ? '조사 중' : '-'}</span>;
}
/** 진행 중인 조사 한 줄 */
export const probeLine = (g: GameState) => (g.probes ?? []).map((x) => `${g.players[x.pid]?.name} POT 조사 중, ${fmtShort(x.due)} 완료`).join(' / ');

export function ProbeBox({ p }: { p: Player }) {
  const g = useGame(), l = lookOf(g, p), n = probeNext(g, p), why = probeBlock(g, p), left = probeLeft(g, p), can = p.status !== '은퇴' && p.agencyId !== 'me';
  if (!can) return null;
  return (
    <div className="probe">
      <div className="row"><b>POT 조사</b>{l && <><b className="num gold" style={{ fontSize: 20 }}>{l.text}</b><span className="sub small">{l.note}</span></>}</div>
      <ol className="probe-steps">{PROBE.map((x, i) => <li key={x.name} data-on={!!p.probe && !l?.old && p.probe.n > i} data-now={probing(g, p)?.n === i + 1}><b>{x.name}</b><span className="sub small">{x.gain}</span></li>)}</ol>
      <div className="row">{n !== null && !left && <button className="btn sm" disabled={!!why} onClick={() => act((s) => startProbe(s, p.id))}>{probeText(n)}, {PROBE[n].days}일 안팎</button>}{why && <span className="sub small">{why}</span>}</div>
    </div>
  );
}
