import { Component, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/styles.css';
import { advance, blockers, maxAp, phase, upcoming, type Step } from './engine/advance';
import { GRADES } from './engine/legacy';
import { fmtDate, WEEK, weekday, won } from './engine/util';
import { Modal, Toasts } from './ui/parts';
import { act, cancelExit, exitGame, go, manualSave, requestExit, toast, useApp, useGame, useRoute, type View } from './ui/store';
import { Agency, Clients, News, Scout } from './ui/Screens';
import { Nego } from './ui/Nego';
import { PlayerCard } from './ui/PlayerCard';
import { Settings, Title } from './ui/Saves';
import { Intro } from './ui/Intro';
import { AgencyLogo } from './ui/Brand';
import { Celebrate } from './ui/Legacy';
import { SeasonAwards } from './ui/Annual';
import { Tour } from './ui/Tour';

const MENU: [View, string, string][] = [['home', '에이전시', '에이전시'], ['clients', '소속 선수', '선수'], ['scout', '선수 발굴', '발굴'], ['nego', '계약 협상', '협상'], ['news', '야구 뉴스', '뉴스']];
const SCREEN: Record<View, () => ReactNode> = { home: Agency, clients: Clients, scout: Scout, nego: Nego, news: News, settings: Settings };
const STEP: [Step, string][] = [['day', '하루'], ['week', '일주일'], ['month', '한 달']];

function Shell() {
  const g = useGame();
  const { saveError, leaving, tour } = useApp();
  const { view, player, tab } = useRoute();
  const Screen = SCREEN[view] ?? Agency;
  const wait = blockers(g).length;
  const live = g.negotiations.filter((n) => n.status === '진행' && n.offers.length).length;
  const badge = (v: View) => (v === 'home' ? g.inbox.length : v === 'nego' ? live : 0);
  const move = (mode: Step) => {
    if (wait) { toast('먼저 승인하거나 결정할 일이 있습니다.', 'bad'); go('home'); return; }
    let stop = false;
    const r = act((s) => { const x = advance(s, mode); stop = blockers(s).length > 0; return x; }, { silent: true });
    if (r) toast(r.msg);
    // 결정할 일이 생겨 멈췄으면 바로 그 화면을 보여 준다
    if (stop) go('home');
  };
  const next = upcoming(g, 1)[0];
  const item = (v: View, t: string, cls = 'nav') => <button key={v} className={cls} aria-current={view === v ? 'page' : undefined} onClick={() => go(v)}>{t}{badge(v) > 0 && <span className="count">{badge(v)}</span>}</button>;
  return (
    <div className="app">
      <nav className="side" aria-label="주요 메뉴"><div className="brand">BASEBALL<br />AGENT <span>2027</span></div><div className="mybrand"><AgencyLogo a={g.agency} size={30} /><b>{g.agency.name}</b></div>{MENU.map(([v, t]) => item(v, t))}<div className="foot">{item('settings', '설정')}<button className="nav" onClick={requestExit}>타이틀 화면으로</button></div></nav>
      <div className="main">
        <header className="top">
          <dl className="kpis" data-tour="kpis">
            <div className="kpi"><dt>{phase(g)}</dt><dd className="num">{fmtDate(g.date)} ({WEEK[weekday(g.date)]})</dd></div>
            <div className="kpi"><dt>자금</dt><dd className="num gold">{won(g.agency.cash)}</dd></div>
            <div className="kpi"><dt>명성<span className="hm"> · {GRADES[g.legacy.grade].name}</span></dt><dd className="num">{g.agency.reputation.toFixed(1)}</dd></div>
            <div className="kpi"><dt>활동력</dt><dd className="num">{g.agency.ap}/{maxAp(g)}</dd></div>
            <button className="gear" aria-label="설정" aria-current={view === 'settings' ? 'page' : undefined} onClick={() => go('settings')}><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" d="M10.300 3h3.400l.5 2.600 1.700 1 2.500-.9 1.700 2.900-2 1.700v2l2 1.700-1.700 2.900-2.500-.9-1.700 1-.5 2.600h-3.400l-.5-2.600-1.700-1-2.500.9-1.700-2.900 2-1.700v-2l-2-1.700 1.700-2.900 2.500.9 1.700-1z" /><circle cx="12" cy="11.300" r="2.700" fill="none" stroke="currentColor" strokeWidth="1.800" /></svg></button>
          </dl>
          <div className="advance" data-tour="advance" role="group" aria-label="시간 진행">
            {STEP.map(([k, t]) => <button key={k} className="btn" onClick={() => move(k)}>{t}</button>)}
            <button className="btn pri" title={`${fmtDate(next.date)}까지. 중요한 일이 생기면 그날 멈춥니다.`} onClick={() => move('event')}>주요 일정까지</button>
          </div>
        </header>
        <main>
          {saveError && <p className="warn bad" style={{ margin: 12 }}>자동 저장에 실패했습니다: {saveError}. 설정에서 JSON으로 내보내 두세요.</p>}
          <Screen />
        </main>
      </div>
      <nav className="bottom" aria-label="모바일 메뉴">{MENU.map(([v, , t]) => item(v, t, ''))}</nav>
      {player && g.players[player] && <PlayerCard key={player} id={player} first={tab} />}
      <Celebrate /><SeasonAwards />
      {tour !== null && !g.gameOver && <Tour />}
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
