/** 구단 단장: 협상 화면의 한마디와 성향, 우리와의 지난 거래 */
import type { ClubOffer, Negotiation } from '../engine/types';
import { gmLine, gmOf, memoryOdds, memoryText, GMS } from '../engine/gm';
import { teamName } from '../engine/data/teams';
import { fmtDate } from '../engine/util';
import { Logo, Panel, Team } from './parts';
import { useGame } from './store';

export function GmTalk({ n, o }: { n: Negotiation; o: ClubOffer }) {
  const g = useGame(), m = gmOf(o.teamId);
  if (!m) return null;
  const memo = g.teams[o.teamId].memo ?? [], edge = Math.round(memoryOdds(g, o.teamId) * 100);
  return (
    <div className="gm"><Logo id={o.teamId} size={44} />
      <div className="grow"><div className="row" style={{ gap: 8 }}><b>{m.name} 단장</b><span className="tag gold">{m.trait.name}</span></div>
        <p className="gm-say">“{o.say ?? gmLine(o.teamId, 'open', n.id)}”</p>
        <p className="sub small">{m.trait.hint}.</p>
        <details><summary>지난 거래: {memoryText(g, o.teamId)}{edge ? <span className={edge > 0 ? 'good' : 'bad'}> (수락 확률 {edge > 0 ? '+' : ''}{edge}%p)</span> : null}</summary>
          {memo.length ? <ul>{memo.map((x, i) => <li key={i} className="small"><span className="sub">{fmtDate(x.d)}</span> {x.t} <span className={x.v > 0 ? 'good' : 'bad'}>{x.v > 0 ? '좋게 기억함' : '아쉽게 기억함'}</span></li>)}</ul> : <p className="sub small">첫 거래입니다. 계약을 맺으면 좋게, 과감한 요구가 거절되거나 제안을 거절하면 아쉽게 기억합니다.</p>}</details></div>
    </div>
  );
}
/** 협상이 없을 때 보는 구단 단장 명단 */
export function GmList() {
  const g = useGame();
  return <Panel title="구단 단장" extra={<span className="sub small">협상 상대의 성향</span>} tour="nego" flush><ul className="items">{Object.keys(GMS).map((id) => { const m = gmOf(id)!; return <li key={id} title={teamName(id)}><div className="hd"><span className="row" style={{ gap: 8 }}><Team id={id} /><b>{m.name}</b></span><span className="tag">{m.trait.name}</span></div><div className="sub small">{m.trait.hint}. {memoryText(g, id)}</div></li>; })}</ul></Panel>;
}
