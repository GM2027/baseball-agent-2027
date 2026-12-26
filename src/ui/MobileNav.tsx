/** 휴대폰 아래쪽 막대와 더보기 패널, 화면 배경. 폭 768px 이하에서만 쓴다. PC 메뉴는 Sidebar.tsx */
import { useState, type ReactNode } from 'react';
import { upcoming, type Step } from '../engine/advance';
import { fmtShort } from '../engine/util';
import { freshCount } from './Desk';
import { ICON } from './Mobile';
import { Modal } from './parts';
import { GROUPS, more } from './Sidebar';
import { goTab, openEditor, requestExit, useGame, useTab, type View } from './store';

type Spot = 'home' | 'clients' | 'nego' | 'work' | 'more';
const Svg = ({ children }: { children: ReactNode }) => <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.700" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
const DOTS = <path d="M5 7h14M5 12h14M5 17h14" />;
const DOCK: [Spot, string, ReactNode, () => void][] = [
  ['home', '홈', ICON.home, () => goTab('home', 'now')], ['clients', '선수 관리', ICON.clients, () => goTab('clients')],
  ['nego', '계약', ICON.nego, () => goTab('nego')], ['work', '업무', more.work, () => goTab('home', 'work')],
];
/** 아래쪽 막대에 이미 있는 화면 */
const inDock = (v: View, tab?: string) => v === 'clients' || v === 'nego' || (v === 'home' && (tab === 'now' || tab === 'work'));

/** 엄지가 닿는 아래쪽 막대: 날짜 진행과 메뉴 */
export function MobileDock({ view, badge, steps, move }: { view: View; badge: (v: View) => number; steps: [Step, string][]; move: (s: Step) => void }) {
  const g = useGame(), next = upcoming(g, 1)[0], home = useTab('home'), news = useTab('news'), [open, setOpen] = useState(false);
  const at: Spot = view === 'home' ? (home === 'now' ? 'home' : home === 'work' || home === 'mail' ? 'work' : 'more') : view === 'clients' || view === 'scout' ? 'clients' : view === 'nego' || view === 'fa' || (view === 'news' && news === 'abroad') ? 'nego' : 'more';
  const count = (k: Spot) => (k === 'home' ? badge('home') : k === 'nego' ? badge('nego') : k === 'work' ? freshCount(g) : 0);
  return (
    <div className="m-dock">
      <div className="m-adv" data-tour="advance" role="group" aria-label="시간 진행">
        {steps.map(([k, t]) => <button type="button" key={k} className="btn" onClick={() => move(k)}>{t}</button>)}
        <button type="button" className="btn pri" onClick={() => move('event')}><span>주요 일정까지</span><small>{fmtShort(next.date)} {next.name}</small></button>
      </div>
      <nav aria-label="모바일 메뉴">{DOCK.map(([k, t, icon, to]) => <button type="button" key={k} aria-current={at === k ? 'page' : undefined} onClick={to}><Svg>{icon}</Svg>{t}{count(k) > 0 && <span className="count">{count(k)}</span>}</button>)}
        <button type="button" aria-haspopup="dialog" aria-expanded={open} aria-current={at === 'more' ? 'page' : undefined} onClick={() => setOpen(true)}><Svg>{DOTS}</Svg>더보기</button></nav>
      {open && <MoreSheet view={view} tab={view === 'home' ? home : view === 'news' ? news : undefined} mail={badge('home')} onClose={() => setOpen(false)} />}
    </div>
  );
}

/** PC 왼쪽 메뉴에 있는 화면을 빠짐없이 모은 하단 패널 */
function MoreSheet({ view, tab, mail, onClose }: { view: View; tab?: string; mail: number; onClose: () => void }) {
  const run = (f: () => void) => () => { onClose(); f(); };
  const [firm, men, ball, rate] = GROUPS.map(([, rows]) => rows.filter((r) => !inDock(r.v, r.tab)));
  const groups: [string, { v: View; tab?: string; also?: string[]; name: string; icon: ReactNode }[]][] = [
    ['선수와 계약', [...men, { v: 'news', tab: 'abroad', name: '해외 진출', icon: more.globe }]], ['회사', [...firm, ...rate]], ['야구', ball],
  ];
  const Cell = ({ name, icon, on, n, to }: { name: string; icon: ReactNode; on?: boolean; n?: number; to: () => void }) => <button type="button" aria-current={on ? 'page' : undefined} onClick={run(to)}><Svg>{icon}</Svg><span>{name}</span>{!!n && <span className="count">{n}</span>}</button>;
  return <Modal label="더보기" onClose={onClose} narrow><div className="dhead"><h2 className="grow">더보기</h2><button type="button" className="btn" onClick={onClose}>닫기</button></div>
    <div className="dbody m-more">{groups.map(([name, rows]) => <section key={name}><h3>{name}</h3><div>{rows.map((r) => <Cell key={r.name} name={r.name} icon={r.icon} on={r.v === view && (!r.tab || r.tab === tab || !!r.also?.includes(tab!))} n={r.tab === 'mail' ? mail : 0} to={() => goTab(r.v, r.tab)} />)}</div></section>)}
      <section><h3>게임</h3><div><Cell name="에디터" icon={more.edit} to={() => openEditor()} /><Cell name="설정" icon={ICON.settings} on={view === 'settings'} to={() => goTab('settings')} /><Cell name="타이틀로" icon={more.exit} to={requestExit} /></div></section></div></Modal>;
}

/** 화면 뒤에 까는 9:16 사진. 위아래 막대 사이를 비율에 맞춰 채운다 */
export const MobileBg = ({ k }: { k: 'office' | 'deal' | 'lounge' }) => <div className="m-bg" aria-hidden="true"><img key={k} src={`${import.meta.env.BASE_URL}m/${k}.webp`} alt="" decoding="async" /></div>;
