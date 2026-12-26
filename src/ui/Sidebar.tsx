/** PC 왼쪽 메뉴. 같은 종류의 화면을 묶고, 탭 안에 있던 화면도 바로 연다. 휴대폰은 MobileNav.tsx의 아래쪽 막대를 쓴다 */
import type { ReactNode } from 'react';
import { branchReady, hasBranch, seated, seatMax } from '../engine/branch';
import { awaySeats } from './Branches';
import { GRADES } from '../engine/legacy';
import { freshCount } from './Desk';
import { AgencyLogo } from './Brand';
import { ICON } from './Mobile';
import { goTab, openEditor, requestExit, useGame, useTab, type View } from './store';

export const more = {
  mail: <path d="M4 6h16v12H4zM4 7l8 6 8-6" />,
  ads: <path d="M4 10v4h3l8 4V6l-8 4zM18 9.500c1.300 1.500 1.300 3.500 0 5M8 14.500 9.500 19h2.500" />,
  money: <path d="M4 7h16v11H4zM4 11h16M15 15h2" />,
  office: <path d="M5 20V5h9v15M14 10h5v10M3 20h18M8 9h3M8 12.500h3M8 16h3" />,
  report: <path d="M5 20h15M7.500 16v-4M12 16V7M16.500 16v-6.500" />,
  rank: <path d="M4 20v-6h5v6M9 20V8h6v12M15 20v-8h5v8M3 20h18" />,
  award: <path d="M8 4h8v5a4 4 0 0 1-8 0zM8 5.500H5c0 3 1 4.500 3.400 4.800M16 5.500h3c0 3-1 4.500-3.400 4.800M12 13v4M8.500 20h7M10 17h4" />,
  feat: <path d="m12 4 2.400 4.900 5.400.8-3.900 3.800.9 5.400-4.800-2.500-4.800 2.500.9-5.400L4.200 9.700l5.400-.8z" />,
  table: <path d="M4 6h16M4 12h16M4 18h16M9 6v12" />,
  games: <path d="M5 6h14v14H5zM5 10.500h14M9 3.500v4M15 3.500v4" />,
  draft: <path d="M9 5h9v15H6V5h3M9 3.500h6v3H9zM9 12l2 2 4-4" />,
  school: <path d="m3 9 9-4 9 4-9 4zM7 11v5c3 2.200 7 2.200 10 0v-5M21 9v5" />,
  work: <path d="M4 8h16v11H4zM9 8V5h6v3M4 13h16M12 12v2" />,
  globe: <path d="M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM4 12h16M12 4c-5 5-5 11 0 16M12 4c5 5 5 11 0 16" />,
  edit: <path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4" />,
  exit: <path d="M13 4H6v16h7M10.500 12H20M16.500 8.500 20 12l-3.500 3.500" />,
};
/** also는 메뉴에 따로 없지만 이 줄에 속하는 탭 */
export interface Row { v: View; tab?: string; also?: string[]; name: string; icon: ReactNode }
export const GROUPS: [string, Row[]][] = [
  ['회사', [
    { v: 'home', tab: 'now', name: '에이전시 현황', icon: ICON.home },
    { v: 'home', tab: 'mail', name: '수신함', icon: more.mail },
    { v: 'home', tab: 'work', name: '업무 센터', icon: more.work },
    { v: 'home', tab: 'ads', name: '스폰서', icon: more.ads },
    { v: 'home', tab: 'money', name: '수입·지출', icon: more.money },
    { v: 'home', tab: 'office', name: '사무실', icon: more.office },
    { v: 'home', tab: 'report', name: '보고서·기록', icon: more.report },
  ]],
  ['선수', [
    { v: 'clients', tab: 'home', name: '소속 선수', icon: ICON.clients },
    { v: 'clients', tab: 'away', name: '해외 선수', icon: more.globe },
    { v: 'scout', name: '선수 발굴', icon: ICON.scout },
    { v: 'nego', name: '계약 협상', icon: ICON.nego },
    { v: 'fa', name: 'FA 시장', icon: ICON.fa },
  ]],
  ['야구', [
    { v: 'news', tab: 'news', name: '소식', icon: ICON.news },
    { v: 'news', tab: 'table', also: ['futures', 'leaders', 'past'], name: '순위·기록', icon: more.table },
    { v: 'news', tab: 'games', also: ['post'], name: '일정·결과', icon: more.games },
    { v: 'news', tab: 'draft', also: ['scouts'], name: '드래프트', icon: more.draft },
    { v: 'news', tab: 'school', name: '고교야구', icon: more.school },
    { v: 'news', tab: 'intl', name: '국제대회', icon: more.globe },
    { v: 'news', tab: 'world', name: '세계 야구 랭킹', icon: more.rank },
  ]],
  ['평가', [
    { v: 'home', tab: 'rank', name: '에이전시 순위', icon: more.rank },
    { v: 'home', tab: 'award', name: '시상식', icon: more.award },
    { v: 'home', tab: 'feat', name: '업적', icon: more.feat },
  ]],
];
const Svg = ({ children }: { children: ReactNode }) => <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;

export function Sidebar({ view, badge }: { view: View; badge: (v: View) => number }) {
  const g = useGame(), home = useTab('home'), news = useTab('news'), men = useTab('clients'), away = awaySeats(g), open = hasBranch(g) || branchReady(g);
  const on = (r: Row) => { if (r.v !== view) return false; const t = view === 'home' ? home : view === 'news' ? news : view === 'clients' ? men : undefined; return !r.tab || r.tab === t || !!r.also?.includes(t!); };
  const item = (r: Row) => {
    const n = r.tab === 'work' ? freshCount(g) : !r.tab || r.tab === 'mail' ? badge(r.v) : 0;
    return <button key={r.name} className="nav" aria-current={on(r) ? 'page' : undefined} onClick={() => goTab(r.v, r.tab)}><Svg>{r.icon}</Svg><span className="grow">{r.name}</span>{r.v === 'clients' && <small className="num">{r.tab === 'away' ? `${away.n}/${away.max}` : `${seated(g, 'home').length}/${seatMax(g, 'home')}`}</small>}{n > 0 && <span className="count">{n}</span>}</button>;
  };
  return (
    <nav className="side" aria-label="주요 메뉴">
      <div className="brand">BASEBALL AGENT <span>2027</span></div>
      <button className="mybrand" onClick={() => goTab('home', 'now')}><AgencyLogo a={g.agency} size={38} /><span><b>{g.agency.name}</b><small>{GRADES[g.legacy.grade].name}</small></span></button>
      <div className="navs">{GROUPS.map(([name, rows]) => <div className="navg" role="group" aria-label={name} key={name}><h2>{name}</h2>{rows.filter((r) => r.tab !== 'away' || open).map(item)}</div>)}</div>
      <div className="foot"><button className="nav" onClick={() => openEditor()}><Svg>{more.edit}</Svg><span className="grow">에디터</span></button>{item({ v: 'settings', name: '설정', icon: ICON.settings })}<button className="nav" onClick={requestExit}><Svg>{more.exit}</Svg><span className="grow">타이틀 화면으로</span></button></div>
    </nav>
  );
}
