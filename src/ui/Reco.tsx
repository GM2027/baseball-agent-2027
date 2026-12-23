/** 드래프트 전에 소속 유망주를 구단에 추천한다. 드래프트 화면과 선수 화면에서 함께 쓴다 */
import { useMemo, useState } from 'react';
import type { Player } from '../engine/types';
import { RECO_MAX, RECO_OPEN, recoClubs, recoLeft, recommend } from '../engine/draft';
import { fmtShort } from '../engine/util';
import { Modal, Team } from './parts';
import { act, useGame } from './store';

const tone = (x: string) => (x === '높음' ? 'good' : x === '낮음' ? 'bad' : '');
export function RecoList({ p }: { p: Player }) {
  const g = useGame(), list = useMemo(() => recoClubs(g, p), [g, p]);
  return (
    <>
      <p className="sub small">활동력 1을 쓰고 구단에 선수를 소개합니다. 선수마다 {RECO_MAX}곳까지 가능하며 {recoLeft(g, p)}곳 남았습니다. 좋게 본 구단은 지명 순서에서 이 선수를 조금 더 높이 평가하고, 그 구단에 지명되면 계약금도 조금 후해집니다. 지명은 구단이 결정합니다.</p>
      <ul className="items">{list.map((x) => <li key={x.id} className="job reco"><div><span className="sub small num">{x.order}순위</span> <Team id={x.id} /><div className="sub small">예상 반응 <span className={tone(x.odds)}>{x.odds}</span>{x.why.length ? `, ${x.why.join(', ')}` : ''}</div></div>
        <button type="button" className={`btn sm ${x.block ? '' : 'pri'}`} disabled={!!x.block} onClick={() => act((s) => recommend(s, p.id, x.id))}>{x.block ?? '추천하기'}</button></li>)}</ul>
    </>
  );
}
export function RecoButton({ p }: { p: Player }) {
  const g = useGame(), [open, setOpen] = useState(false), soon = g.date.slice(5) < RECO_OPEN, left = recoLeft(g, p);
  return <><button className="btn sm" disabled={soon} onClick={() => setOpen(true)}>{soon ? `${fmtShort(`${g.year}-${RECO_OPEN}`)}부터 추천` : left ? `구단에 추천 (${left}곳 남음)` : '추천 결과'}</button>
    {open && <Modal label={`${p.name} 구단 추천`} onClose={() => setOpen(false)} narrow><div className="dhead"><h2 className="grow">{p.name}, 구단에 추천</h2><button className="btn" onClick={() => setOpen(false)}>닫기</button></div><div className="dbody"><RecoList p={p} /></div></Modal>}</>;
}
