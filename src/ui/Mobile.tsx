/** 휴대폰 전용 화면 틀과 카드 목록. 폭 760px 이하에서만 쓰며 모양은 mobile.css에 있다. PC 화면은 여기와 무관하다 */
import { potOf } from '../engine/value';
import { lookOf } from '../engine/probe';
import { LookTag } from './Probe';
import { AbroadMark, Nat } from './Flag';
import { useSyncExternalStore, type ReactNode } from 'react';
import type { Player } from '../engine/types';
import { maxAp, phase, upcoming, type Step } from '../engine/advance';
import { fmtShort, WEEK, weekday, won } from '../engine/util';
import { AgencyLogo } from './Brand';
import { Portrait } from './Portrait';
import { DutyTag, FaTag, Delta } from './parts';
import { go, openPlayer, useGame, type View } from './store';

const QUERY = '(max-width: 760px)';
export const useMobile = () => useSyncExternalStore((f) => { const m = matchMedia(QUERY); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, () => matchMedia(QUERY).matches);

export const ICON: Record<View, ReactNode> = {
  home: <path d="M4 20V9l8-5 8 5v11M4 20h16M9.500 20v-5h5v5M9 11h.01M15 11h.01" />,
  clients: <><circle cx="12" cy="8" r="3.600" /><path d="M4.500 20c.6-4 3.700-6 7.500-6s6.900 2 7.500 6" /></>,
  scout: <><circle cx="11" cy="11" r="6" /><path d="m15.500 15.500 4.500 4.500" /></>,
  nego: <path d="M6 3.500h8l4 4v13H6zM14 3.500v4h4M9 12h6M9 15.500h4" />,
  fa: <path d="M4 19V9M9.500 19V5M15 19v-7M20 19V8M3 19h18" />,
  news: <path d="M4 5h13v14H5.500A1.500 1.500 0 0 1 4 17.500zM17 9h3v8.500a1.500 1.500 0 0 1-3 0M7 8.500h7M7 12h7M7 15.500h4" />,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M10.3 5.2L10.5 2.5L13.5 2.5L13.7 5.2L15.6 6.0L17.6 4.2L19.8 6.4L18.0 8.4L18.8 10.3L21.5 10.5L21.5 13.5L18.8 13.7L18.0 15.6L19.8 17.6L17.6 19.8L15.6 18.0L13.7 18.8L13.5 21.5L10.5 21.5L10.3 18.8L8.4 18.0L6.4 19.8L4.2 17.6L6.0 15.6L5.2 13.7L2.5 13.5L2.5 10.5L5.2 10.3L6.0 8.4L4.2 6.4L6.4 4.2L8.4 6.0z" /></>,
};
const Icon = ({ v }: { v: View }) => <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.700" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICON[v]}</svg>;

/** 한 줄로 줄인 위쪽 막대: 날짜, 자금, 활동력 */
export function MobileTop({ view }: { view: View }) {
  const g = useGame();
  return (
    <header className="m-top" data-tour="kpis">
      <button type="button" className="m-logo" aria-label={`${g.agency.name} 현황`} onClick={() => go('home')}><AgencyLogo a={g.agency} size={36} /></button>
      <div className="grow"><b className="num">{g.date.replaceAll('-', '.')} ({WEEK[weekday(g.date)]})</b><span className="sub">{phase(g)}</span></div>
      <div className="r"><b className="num gold">{won(g.agency.cash)}</b><span className="sub">활동력 <span className="num">{g.agency.ap}/{maxAp(g)}</span></span></div>
      <button type="button" className="m-gear" aria-label="설정" aria-current={view === 'settings' ? 'page' : undefined} onClick={() => go('settings')}><Icon v="settings" /></button>
    </header>
  );
}

/** 엄지가 닿는 아래쪽 막대: 날짜 진행과 메뉴 */
export function MobileDock({ view, menu, badge, steps, move }: { view: View; menu: [View, string][]; badge: (v: View) => number; steps: [Step, string][]; move: (s: Step) => void }) {
  const next = upcoming(useGame(), 1)[0];
  return (
    <div className="m-dock">
      <div className="m-adv" data-tour="advance" role="group" aria-label="시간 진행">
        {steps.map(([k, t]) => <button type="button" key={k} className="btn" onClick={() => move(k)}>{t}</button>)}
        <button type="button" className="btn pri" onClick={() => move('event')}><span>주요 일정까지</span><small>{fmtShort(next.date)} {next.name}</small></button>
      </div>
      <nav aria-label="모바일 메뉴">{menu.map(([v, t]) => <button type="button" key={v} aria-current={view === v ? 'page' : undefined} onClick={() => go(v)}><Icon v={v} />{t}{badge(v) > 0 && <span className="count">{badge(v)}</span>}</button>)}</nav>
    </div>
  );
}

/** 표 대신 쓰는 선수 카드. 누르면 선수 정보가 열린다 */
export function PlayerTile({ p, tags, sub, line, children }: { p: Player; tags?: ReactNode; sub: ReactNode; line?: ReactNode; children?: ReactNode }) {
  const g = useGame();
  return (
    <li className="pc" data-me={p.agencyId === 'me'}>
      <button type="button" className="pc-main" onClick={() => openPlayer(p.id)}>
        <Portrait p={p} size={58} />
        <span className="pc-txt"><span className="pc-name"><b>{p.name}</b><Nat n={p.nationality} short /><span className="tag">{p.pos}</span><AbroadMark p={p} /><DutyTag p={p} /><FaTag p={p} />{tags}</span><span className="sub small pc-sub">{sub}</span>{line && <span className="sub small pc-sub">{line}</span>}</span>
        <span className="pc-ovr"><small className="sub">OVR</small><b className="num">{p.ovr}</b><small><Delta p={p} /></small>{potOf(p) !== null && <small className="gold num">POT {potOf(p)}</small>}{lookOf(g, p) && <small className="num nw">POT <LookTag p={p} /></small>}</span>
      </button>
      {children && <div className="pc-foot">{children}</div>}
    </li>
  );
}
/** 카드 아래 수치 한 칸 */
export const Fact = ({ name, children }: { name: string; children: ReactNode }) => <span className="fact"><small className="sub">{name}</small><b>{children}</b></span>;

/** 표 머리글 대신 쓰는 정렬 선택 */
export function SortBar<K extends string>({ value, desc, opts, set }: { value: K; desc: boolean; opts: [K, string][]; set: (v: { key: K; desc: boolean }) => void }) {
  return (
    <div className="m-sort"><select aria-label="정렬 기준" value={value} onChange={(e) => set({ key: e.target.value as K, desc })}>{opts.map(([k, t]) => <option key={k} value={k}>{t} 순서</option>)}</select>
      <button type="button" className="btn" onClick={() => set({ key: value, desc: !desc })}>{desc ? '높은 순 ↓' : '낮은 순 ↑'}</button></div>
  );
}
