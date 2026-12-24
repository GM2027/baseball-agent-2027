import { Component, lazy, StrictMode, Suspense, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/styles.css';
import './ui/mobile.css';
import { advance, blockers, maxAp, phase, upcoming, type Step } from './engine/advance';
import { GRADES } from './engine/legacy';
import { fmtDate, WEEK, weekday, won } from './engine/util';
import { Modal, Toasts } from './ui/parts';
import { AdRoom } from './ui/Ads';
import { act, cancelExit, exitGame, go, manualSave, toast, useApp, useGame, useRoute, type View } from './ui/store';
import { Agency, Clients, News, Scout } from './ui/Screens';
import { Nego } from './ui/Nego';
import { Fa } from './ui/Fa';
import { PlayerCard } from './ui/PlayerCard';
import { Settings, Title } from './ui/Saves';
import { Intro } from './ui/Intro';
import { Sidebar } from './ui/Sidebar';
import { Celebrate } from './ui/Legacy';
import { DraftDay, Undrafted } from './ui/DraftShow';
import { SeasonAwards } from './ui/Annual';
import { turnOf, YearGate } from './ui/YearTurn';
import { Tour } from './ui/Tour';
import { Over } from './ui/Ending';
import { wireTaps } from './ui/sound';
import { MobileDock, MobileTop, useMobile } from './ui/Mobile';

/** 에디터는 열 때 내려받는다 */
const Editor = lazy(() => import('./ui/Editor').then((m) => ({ default: m.Editor })));
/** 휴대폰 아래쪽 막대의 메뉴. PC는 ui/Sidebar.tsx */
const MENU: [View, string][] = [['home', '에이전시'], ['clients', '선수'], ['scout', '발굴'], ['nego', '협상'], ['news', '뉴스']];
const SCREEN: Record<View, () => ReactNode> = { home: Agency, clients: Clients, scout: Scout, nego: Nego, fa: Fa, news: News, settings: Settings };
const STEP: [Step, string][] = [['day', '하루'], ['week', '일주일'], ['month', '한 달']];

function Shell() {
  const g = useGame();
  const { saveError, leaving, tour } = useApp();
  const { view, player, tab } = useRoute();
  const mob = useMobile();
  const Screen = SCREEN[view] ?? Agency;
  const wait = blockers(g).length, turn = !!turnOf(g);
  const live = g.negotiations.filter((n) => n.status === '진행' && n.offers.length).length;
  const badge = (v: View) => (v === 'home' ? g.inbox.length : v === 'nego' ? live : 0);
  const move = (mode: Step) => {
    if (turn) return;
    if (wait) { toast('먼저 승인하거나 결정할 일이 있습니다.', 'bad'); go('home'); return; }
    let stop = false;
    const r = act((s) => { const x = advance(s, mode); stop = blockers(s).length > 0; return x; }, { silent: true, day: true });
    if (r) toast(r.msg);
    // 결정할 일이 생겨 멈췄으면 바로 그 화면을 보여 준다
    if (stop) go('home');
  };
  const next = upcoming(g, 1)[0];
  return (
    <div className="app">
      {!mob && <Sidebar view={view} badge={badge} />}
      <div className="main">
        {mob ? <MobileTop view={view} /> : <header className="top">
          <dl className="kpis" data-tour="kpis">
            <div className="kpi"><dt>{phase(g)}</dt><dd className="num">{fmtDate(g.date)} ({WEEK[weekday(g.date)]})</dd></div>
            <div className="kpi"><dt>자금</dt><dd className="num gold">{won(g.agency.cash)}</dd></div>
            <div className="kpi"><dt>명성 · {GRADES[g.legacy.grade].name}</dt><dd className="num">{g.agency.reputation.toFixed(1)}</dd></div>
            <div className="kpi"><dt>활동력</dt><dd className="num">{g.agency.ap}/{maxAp(g)}</dd></div>
          </dl>
          <div className="advance" data-tour="advance" role="group" aria-label="시간 진행">
            {STEP.map(([k, t]) => <button key={k} className="btn" onClick={() => move(k)}>{t}</button>)}
            <button className="btn pri" title={`${fmtDate(next.date)}까지. 중요한 일이 생기면 그날 멈춥니다.`} onClick={() => move('event')}>주요 일정까지</button>
          </div>
        </header>}
        <main>
          {saveError && <p className="warn bad" style={{ margin: 12 }}>자동 저장에 실패했습니다: {saveError}. 설정에서 JSON으로 내보내 두세요.</p>}
          <Screen />
        </main>
      </div>
      {mob && <MobileDock view={view === 'fa' ? 'nego' : view} menu={MENU} badge={badge} steps={STEP} move={move} />}
      {player && g.players[player] && <PlayerCard key={player} id={player} first={tab} />}
      <YearGate />
      {turn ? null : g.draft && !g.draft.seen && g.draft.year === g.year ? <DraftDay /> : <><Undrafted /><Celebrate /><SeasonAwards /></>}
      {tour !== null && !g.gameOver && <Tour />}
      {leaving && <Modal label="타이틀 화면으로 나가기" narrow onClose={cancelExit}><div className="dbody"><h2>저장하고 나갈까요?</h2><p>자동 저장이 꺼져 있습니다. 저장하지 않으면 마지막 저장 이후의 진행이 사라집니다.</p></div>
        <div className="dfoot" style={{ flexWrap: 'wrap' }}><button className="btn" onClick={cancelExit}>취소</button><button className="btn danger" onClick={() => void exitGame()}>저장하지 않고 나가기</button><button className="btn pri" onClick={() => void manualSave(g.slot).then((ok) => { if (ok) void exitGame(); })}>저장하고 나가기</button></div></Modal>}
      {g.gameOver && g.legacy.queue[0]?.type !== 'end' && <Over />}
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
const App = () => { const { game, intro, editor } = useApp(); return <>{game ? <><Shell /><AdRoom /></> : <Title />}{editor && <Suspense fallback={null}><Editor at={editor} /></Suspense>}{intro && <Intro g={intro} />}<Toasts /></>; };
wireTaps();
createRoot(document.getElementById('root')!).render(<StrictMode><Guard><App /></Guard></StrictMode>);
