/** 구단 단장과 담당자: 협상 화면의 한마디와 성향, 우리와의 지난 거래 */
import type { ClubOffer, Negotiation } from '../engine/types';
import { gmLine, gmOf, memoryOdds, memoryText } from '../engine/gm';
import { clubLevel, clubRel, staffOf } from '../engine/desk';
import { Tags } from './Desk';
import { fmtDate } from '../engine/util';
import { Logo } from './parts';
import { useGame } from './store';

export function GmTalk({ n, o }: { n: Negotiation; o: ClubOffer }) {
  const g = useGame(), m = gmOf(o.teamId, g), who = staffOf(g, o.teamId), rel = <p className="sub small">우리 회사와의 관계 {Math.round(clubRel(g, o.teamId))}, {clubLevel(clubRel(g, o.teamId))}</p>;
  if (!m) return <div className="gm"><Logo id={o.teamId} size={44} /><div className="grow"><div className="row" style={{ gap: 8 }}><b>{who.name} {who.role}</b><Tags list={who.tags} /></div>{rel}</div></div>;
  const memo = g.teams[o.teamId].memo ?? [], edge = Math.round(memoryOdds(g, o.teamId) * 100);
  return (
    <div className="gm"><Logo id={o.teamId} size={44} />
      <div className="grow"><div className="row" style={{ gap: 8 }}><b>{m.name} 단장</b><span className="tag gold">{m.trait.name}</span><Tags list={who.tags} /></div>
        <p className="gm-say">“{o.say ?? gmLine(o.teamId, 'open', n.id, g)}”</p>
        <p className="sub small">{m.trait.hint}.</p>{rel}
        <details><summary>지난 거래: {memoryText(g, o.teamId)}{edge ? <span className={edge > 0 ? 'good' : 'bad'}> (수락 확률 {edge > 0 ? '+' : ''}{edge}%p)</span> : null}</summary>
          {memo.length ? <ul>{memo.map((x, i) => <li key={i} className="small"><span className="sub">{fmtDate(x.d)}</span> {x.t} <span className={x.v > 0 ? 'good' : 'bad'}>{x.v > 0 ? '좋게 기억함' : '아쉽게 기억함'}</span></li>)}</ul> : <p className="sub small">첫 거래입니다. 계약을 맺으면 좋게, 과감한 요구가 거절되거나 제안을 거절하면 아쉽게 기억합니다.</p>}</details></div>
    </div>
  );
}
