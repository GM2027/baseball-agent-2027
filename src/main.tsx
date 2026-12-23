import { Component, StrictMode, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/styles.css';
import { advance, blockers, maxAp, phase, upcoming } from './engine/advance';
import { fmtDate, WEEK, weekday, won } from './engine/util';
import { Modal, Toasts } from './ui/parts';
import { act, cancelExit, exitGame, go, manualSave, requestExit, toast, useApp, useGame, useRoute, type View } from './ui/store';
import { AgencyView, Clients, Dashboard, League, Market, News, Scouting } from './ui/Screens';
import { Nego } from './ui/Nego';
import { PlayerCard } from './ui/PlayerCard';
import { Settings, Title } from './ui/Saves';
import { GoalAsk, Intro } from './ui/Intro';
import { AgencyLogo } from './ui/Brand';

const MENU: [View, string][] = [['home', '대시보드'], ['clients', '소속 선수'], ['market', '선수 시장'], ['nego', '계약 협상'], ['scout', '스카우팅'], ['league', '리그 기록'], ['agency', '에이전시 경영'], ['news', '뉴스'], ['settings', '설정']];
const SCREEN: Record<View, () => ReactNode> = { home: Dashboard, clients: Clients, market: Market, nego: Nego, scout: Scouting, league: League, agency: AgencyView, news: News, settings: Settings };

function Shell() {
  const g = useGame();
  const { saveError, intro, leaving } = useApp();
  const { view, player } = useRoute();
  const [more, setMore] = useState(false);
  const Screen = SCREEN[view] ?? Dashboard;
  const wait = blockers(g).length;
  const live = g.negotiations.filter((n) => n.status === '진행').length;
  const badge = (v: View) => (v === 'home' ? g.inbox.length : v === 'nego' ? live : 0);
  const move = (mode: 'day' | 'week' | 'event') => {
    if (wait) { toast('결재함에 먼저 처리해야 할 항목이 있습니다.', 'bad'); go('home'); return; }
    const r = act((s) => advance(s, mode), { silent: true });
    if (r) toast(r.msg);
  };
  const next = upcoming(g, 1)[0];
  const item = ([v, t]: [View, string], cls = 'nav') => <button key={v} className={cls} aria-current={view === v ? 'page' : undefined} onClick={() => { setMore(false); go(v); }}>{t}{badge(v) > 0 && <span className="count">{badge(v)}</span>}</button>;
  return (
    <div className="app">
      <nav className="side" aria-label="주요 메뉴"><div className="brand">BASEBALL<br />AGENT <span>2027</span></div><div className="mybrand"><AgencyLogo a={g.agency} size={30} /><b>{g.agency.name}</b></div>{MENU.map((m) => item(m))}<button className="nav exit" onClick={requestExit}>타이틀 화면으로</button></nav>
      <div className="main">
        <header className="top">
          <dl className="kpis">
            <div className="kpi"><dt>{phase(g)}</dt><dd className="num">{fmtDate(g.date)} ({WEEK[weekday(g.date)]})</dd></div>
            <div className="kpi"><dt>자금</dt><dd className="num gold">{won(g.agency.cash)}</dd></div>
            <div className="kpi"><dt>명성</dt><dd className="num">{g.agency.reputation.toFixed(1)}</dd></div>
            <div className="kpi"><dt>활동력</dt><dd className="num">{g.agency.ap}/{maxAp(g)}</dd></div>
          </dl>
          <div className="advance">
            <button className="btn" onClick={() => move('day')}>하루 진행</button><button className="btn" onClick={() => move('week')}>일주일</button>
            <button className="btn pri" title={`${fmtDate(next.date)}까지. 중요한 일이 생기면 멈춥니다.`} onClick={() => move('event')}>다음 일정까지</button>
          </div>
        </header>
        <main>
          {saveError && <p className="warn bad" style={{ margin: 12 }}>자동 저장에 실패했습니다: {saveError}. 설정에서 JSON으로 내보내 두세요.</p>}
          <Screen />
        </main>
      </div>
      <nav className="bottom" aria-label="모바일 메뉴">{([['home', '홈'], ['clients', '선수'], ['market', '시장'], ['nego', '협상']] as [View, string][]).map((m) => item(m, ''))}<button aria-expanded={more} onClick={() => setMore(true)}>전체</button></nav>
      {more && <Modal label="전체 메뉴" narrow onClose={() => setMore(false)}><div className="dbody" style={{ gap: 2 }}>{MENU.map((m) => item(m))}</div><div className="dfoot"><button className="btn grow" onClick={() => { setMore(false); requestExit(); }}>타이틀 화면으로</button><button className="btn" onClick={() => setMore(false)}>닫기</button></div></Modal>}
      {player && g.players[player] && <PlayerCard key={player} id={player} />}
      {g.agency.goalAsk && !intro && !g.gameOver && <GoalAsk />}
      {leaving && <Modal label="타이틀 화면으로 나가기" narrow onClose={cancelExit}><div className="dbody"><h2>저장하고 나갈까요?</h2><p>자동 저장이 꺼져 있습니다. 저장하지 않으면 마지막 저장 이후의 진행이 사라집니다.</p></div>
        <div className="dfoot" style={{ flexWrap: 'wrap' }}><button className="btn" onClick={cancelExit}>취소</button><button className="btn danger" onClick={() => void exitGame()}>저장하지 않고 나가기</button><button className="btn pri" onClick={() => void manualSave(g.slot).then((ok) => { if (ok) void exitGame(); })}>저장하고 나가기</button></div></Modal>}
      {g.gameOver && <Modal label="폐업" narrow onClose={() => undefined}><div className="dbody"><h2>에이전시 폐업</h2><p>{g.gameOver}</p><p className="sub">이전 저장을 불러오거나 새 게임을 시작할 수 있습니다.</p></div><div className="dfoot"><button className="btn pri" onClick={() => void exitGame(true)}>시작화면으로</button></div></Modal>}
    </div>
  );
}

class Guard extends Component<{ children: ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) { return { err }; }
  render() {
    return this.state.err ? <div className="page"><h1>화면을 표시하지 못했습니다</h1><p className="sub">{this.state.err.message}</p><p>저장된 게임은 그대로 있습니다.</p><button className="btn pri" style={{ justifySelf: 'start' }} onClick={() => { location.hash = '/home'; location.reload(); }}>다시 시작</button></div> : this.props.children;
  }
}
const App = () => { const { game, intro } = useApp(); return <>{game ? <Shell /> : <Title />}{intro && <Intro g={intro} />}<Toasts /></>; };
createRoot(document.getElementById('root')!).render(<StrictMode><Guard><App /></Guard></StrictMode>);
