/** 이전 직업의 그림과 아이콘, 직업 선택 카드, 대표 프로필의 전문 분야 */
import type { CSSProperties, ReactNode } from 'react';
import type { AgentOrigin } from '../engine/types';
import { ORIGINS } from '../engine/founding';
import { AREAS, AREA_IDS, JOBS, levelOf, originOf, ROOKIE_PACE, SKILL_STEPS, toNext } from '../engine/skill';
import { crewOf } from '../engine/crew';
import { Art } from './Art';
import { Panel } from './parts';
import { useGame } from './store';

const JOB: Record<AgentOrigin, ReactNode> = {
  player: <path d="m5 19 9.500-9.500M14 6.500l3.500-3 3 3-3 3.500zM4 17.500 6.500 20M6 7.500a2.500 2.500 0 1 0 0-.1" />,
  scout: <><circle cx="7" cy="15.500" r="3.500" /><circle cx="17" cy="15.500" r="3.500" /><path d="M10.500 15.500h3M4 14l2-8h3l1 6M20 14l-2-8h-3l-1 6" /></>,
  front: <path d="M4 20V9l8-5 8 5v11M3 20h18M9 20v-5h6v5M8.500 11h.01M12 11h.01M15.500 11h.01" />,
  marketing: <path d="M4 10v4h3l8 4.500v-13L7 10zM18 9.500c1.300 1.400 1.300 3.600 0 5M8 14.500 9.500 20" />,
  rookie: <path d="M4 8h16v11H4zM9 8V5h6v3M4 13h16M12 12v2" />,
};
const FILE: Record<AgentOrigin, string> = { player: 'retired_player', scout: 'scout', front: 'front_office', marketing: 'marketing', rookie: 'rookie_agent' };
export const JobIcon = ({ k, size = 20 }: { k: AgentOrigin; size?: number }) => <svg className="jicon" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.700" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{JOB[k]}</svg>;
export const JobPic = ({ k, now }: { k: AgentOrigin; now?: boolean }) => <span className="jpic"><Art src={`career/career_${FILE[k]}`} w={396} h={667} now={now} instead={<JobIcon k={k} size={44} />} /></span>;
/** 전용 선택지에 붙는 표시 */
export const JobMark = ({ k }: { k: AgentOrigin }) => <span className="tag job"><JobIcon k={k} size={14} />{ORIGINS[k].label}</span>;

/** 새 게임의 직업 선택 */
export function JobCards({ value, onChange, color }: { value: AgentOrigin; onChange: (k: AgentOrigin) => void; color: string }) {
  const J = JOBS[value];
  return <fieldset className="cgroup" style={{ '--co': color } as CSSProperties}><legend>이전 직업</legend>
    <div className="choices jobs">{(Object.keys(ORIGINS) as AgentOrigin[]).map((k) => <label key={k} className="choice"><input type="radio" className="sr" name="origin" checked={value === k} onChange={() => onChange(k)} /><JobPic k={k} now /><b>{ORIGINS[k].label}</b></label>)}</div>
    <div className="jinfo" key={value} aria-live="polite"><p>{ORIGINS[value].desc}</p><dl><dt>전문 분야</dt><dd>{J.focus.join(', ')}</dd><dt>전용 선택지</dt><dd>{J.ways.join(', ')}</dd></dl>
      <p className="sub small">{value === 'rookie' ? `익숙한 분야는 없지만 모든 전문성 경험을 ${Math.round((ROOKIE_PACE - 1) * 100)}% 빨리 쌓습니다. ` : ''}시작 자금, 활동력, 선수 정원, 명성은 모든 직업이 같습니다.</p></div></fieldset>;
}

/** 대표 프로필: 이전 직업과 분야별 전문성, 담당 직원 */
export function AgentProfile() {
  const g = useGame(), o = originOf(g), crew = crewOf(g);
  return <Panel title="대표 에이전트"><div className="aprof"><JobPic k={o} /><div>
    <div><b>{g.agent.name}</b> <JobMark k={o} /><p className="sub small">{JOBS[o].how}에 강합니다. {JOBS[o].focus.join(', ')}</p></div>
    <dl className="askill">{AREA_IDS.map((a) => { const l = levelOf(g, a); return <div key={a} title={AREAS[a].desc}><dt>{AREAS[a].name}</dt><dd><span className="bar"><i style={{ width: `${((l + (l < SKILL_STEPS.length ? toNext(g, a) : 0)) / SKILL_STEPS.length) * 100}%` }} /></span><b className="num">{l}단계</b></dd></div>; })}</dl></div></div>
    <p className="sub small">맡은 일을 마칠 때마다 그 분야의 전문성이 쌓이고, 2단계와 4단계에서 전문 대응 방법이 열립니다.{crew.length > 0 && ` 담당 직원: ${crew.map((x) => `${x.name} ${x.title}`).join(', ')}.`}</p></Panel>;
}
