/** 창립 시네마틱과 첫 영입 목표 선택 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { FirstGoal, GameState } from '../engine/types';
import { OFFICES } from '../engine/data/config';
import { GOALS, ORIGINS, setFirstGoal } from '../engine/founding';
import { fmtDate } from '../engine/util';
import { AgencyLogo, AgentPhoto } from './Brand';
import { Modal } from './parts';
import { act, endIntro, enterIntro, go } from './store';
import { presetMarket } from './Screens';

/** 어두워짐 → 창립 서류 → 로고 → 에이전트 → 사무실 → 대시보드로 전환 */
const TIMES = [900, 3000, 2600, 2800, 2600, 900];
export function Intro({ g }: { g: GameState }) {
  const [scene, setScene] = useState(0);
  const skip = useRef<HTMLButtonElement>(null);
  const leave = useCallback(() => { enterIntro(); setScene(5); }, []);
  useEffect(() => {
    skip.current?.focus();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) leave();
  }, [leave]);
  useEffect(() => {
    const t = setTimeout(() => { if (scene === 5) endIntro(); else if (scene === 4) leave(); else setScene(scene + 1); }, TIMES[scene]);
    return () => clearTimeout(t);
  }, [scene, leave]);
  const a = g.agency, on = (n: number) => `scene ${scene === n || (n === 4 && scene === 5) ? 'on' : ''}`;
  return (
    <div className={`intro ${scene === 5 ? 'out' : ''}`} role="dialog" aria-label="에이전시 창립" onKeyDown={(e) => { if (e.key === 'Escape') leave(); }}>
      <div className={on(1)}>
        <div className="paper back"><h3>에이전트 계약서</h3><i /><i /><i /><i className="s" /><i /><i className="s" /><p className="sign">{g.agent.name}</p></div>
        <div className="paper"><h3>법인 설립 등기</h3><dl><dt>상호</dt><dd>{a.name}</dd><dt>본점</dt><dd>대한민국 {a.region}</dd><dt>대표자</dt><dd>{g.agent.name}</dd><dt>설립일</dt><dd>{fmtDate(g.startDate)}</dd></dl><i /><i className="s" /><span className="seal" style={{ color: a.color }}><AgencyLogo a={a} size={58} /></span></div>
      </div>
      <div className={on(2)}><AgencyLogo a={a} size={148} /><p className="iname">{a.name}</p></div>
      <div className={on(3)}><AgentPhoto a={g.agent} size={168} /><p className="iname sm">{g.agent.name}</p><p className="isub">대표 에이전트{g.agent.origin && `, ${ORIGINS[g.agent.origin].label}`}</p><p className="isub gold">{fmtDate(g.startDate)} 창립</p></div>
      <div className={`${on(4)} office`}><img src={`${import.meta.env.BASE_URL}title.webp`} alt="" /><p className="isub">{a.region} {OFFICES[a.office].name}</p></div>
      {scene < 5 && <button ref={skip} className="btn skip" onClick={leave}>건너뛰기</button>}
    </div>
  );
}

const PATHS: Record<FirstGoal, () => void> = {
  prospect: () => go('scout'),
  free: () => { presetMarket({ status: '무소속' }); go('market'); },
  pro: () => { presetMarket({ status: '프로' }); go('market'); },
};
export const goToGoal = (k: FirstGoal) => PATHS[k]();
export function GoalAsk() {
  const pick = (k: FirstGoal | null) => { act((s) => { setFirstGoal(s, k); }); if (k) goToGoal(k); };
  return (
    <Modal label="첫 영입 목표" onClose={() => pick(null)}>
      <div className="dbody"><h2>첫 영입 목표를 정하세요</h2><p className="sub">목표에 맞는 화면으로 안내합니다. 선수와의 계약은 직접 제안해야만 이뤄지며, 목표를 이루면 명성이 오릅니다.</p>
        <div className="goals">{(Object.keys(GOALS) as FirstGoal[]).map((k) => <button key={k} className="goal" onClick={() => pick(k)}><b>{GOALS[k].label}</b><span className="sub small">{GOALS[k].desc}</span></button>)}</div></div>
      <div className="dfoot"><button className="btn" onClick={() => pick(null)}>목표 없이 시작</button></div>
    </Modal>
  );
}
