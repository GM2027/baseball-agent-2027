/** 운영 매니저가 안내하는 튜토리얼. 화면을 옮겨 가며 설명만 하고, 날짜·계약·자금은 플레이어가 직접 누를 때만 바뀐다. */
import { useEffect, useRef } from 'react';
import { clients } from '../engine/util';
import { goTab, setTour, toast, useApp, useGame, useRoute, type View } from './store';

/** spot은 밝게 남겨 둘 곳 (data-tour). 없는 이름이면 화면 전체를 어둡게 하거나 그대로 둔다 */
interface Step { spot: string; view?: View; tab?: string; title: string; body: string; todo?: string }
const STEPS: Step[] = [
  { spot: 'hello', view: 'home', title: '첫 출근을 환영합니다', body: '{name} 대표님, 반갑습니다. 에이전시 운영 매니저입니다. 선수와 계약하고, 구단과 협상해 받은 수수료로 회사를 키우는 것이 우리 일입니다. 제가 차례로 안내해 드릴게요.' },
  { spot: 'kpis', title: '자금과 활동력', body: '대표님이 늘 챙기셔야 할 숫자입니다. 영입 제안과 스카우팅에는 활동력이 들고, 활동력은 매주 월요일에 다시 찹니다. 임대료와 인건비가 매달 나가고, 정산을 석 달 연달아 미루면 문을 닫게 되니 여유를 남겨 두세요.' },
  { spot: 'mission', view: 'scout', title: '스카우팅으로 선수 찾기', body: '아직 저희가 아는 선수는 한 명도 없습니다. 스카우팅을 맡기면 일주일쯤 뒤 선수 다섯 명의 보고서가 도착해요. 신생 에이전시는 고교와 대학 유망주, 독립리그 선수부터 영입할 수 있습니다.', todo: '고교나 대학 발굴을 시작해 보세요. 비용 300만 원과 활동력 2가 들고, 한 달에 한 번만 할 수 있습니다.' },
  { spot: 'advance', title: '날짜 진행하기', body: '날짜는 이 버튼을 누르실 때만 지나갑니다. 보고서가 도착하거나 승인하실 일이 생기면 그날 멈추고 알려 드릴게요.', todo: '발굴 보고서가 도착할 때까지 날짜를 진행해 보세요.' },
  { spot: 'list', view: 'scout', title: '첫 선수 영입하기', body: '찾아낸 선수가 여기에 모입니다. 난이도는 선수가 원하는 조건을 그대로 맞췄을 때를 기준으로 했어요. 수수료와 위약금, 약속 같은 세부 조항도 정하실 수 있습니다. 고교생은 보호자의 동의도 필요하니 먼저 만나 보시면 좋습니다. 얼마나 클지를 뜻하는 POT는 계약한 뒤에야 알 수 있으니 OVR, 나이, 성적을 보고 판단해 주세요.', todo: '영입을 누르고 조건을 확인한 뒤 계약을 제안해 보세요.' },
  { spot: 'inbox', view: 'home', title: '처리할 일 확인하기', body: '매달 1일의 운영비 결재, 광고 제안, 선수와 구단의 업무 의뢰를 급한 순서로 모아 두겠습니다. 승인이 필요한 일은 먼저 처리해 주셔야 날짜를 진행할 수 있습니다. 모든 업무는 업무 센터에서, 지난 기록은 수신함에서 볼 수 있습니다.' },
  { spot: 'nego', view: 'nego', title: '구단과 협상하기', body: '소속 선수에게 온 구단의 제안을 여기서 비교하고 고르시면 됩니다. 단장마다 성향이 다르고 저희와의 지난 거래를 기억하니, 상대에 맞춰 요구해 보세요. 마지막 확인을 누르셔야 계약이 맺어지고, 계약금과 연봉의 일부가 수수료로 들어옵니다.' },
  { spot: 'draft', view: 'news', tab: 'draft', title: '드래프트 준비하기', body: '신인 드래프트는 9월 13일입니다. 8월 1일부터는 소속 유망주를 구단 세 곳까지 추천하실 수 있어요. 대학 2학년은 6월부터 8월 사이에 얼리 드래프트를 신청할 수 있고요. 유망 에이전시가 되면 졸업반 선수는 드래프트 대신 해외 하부리그로 바로 갈 수도 있습니다. 지명은 구단이 정합니다.' },
  { spot: 'grade', view: 'home', title: '세계 1위를 향해', body: '계약과 선수의 성적이 쌓이면 회사가 성장해 프로 2군과 무소속 선수, 그다음 1군과 FA 선수까지 영입할 수 있습니다. 세계 1위까지 함께 가 보시죠. 제 안내를 다시 보거나 효과음을 끄시려면 설정을 열어 주세요.' },
];

export function Tour() {
  const g = useGame(), { tour } = useApp(), { player } = useRoute();
  const at = tour ?? 0, s = STEPS[at], last = at === STEPS.length - 1;
  const n = clients(g).length, wait = g.missions.length, base = useRef({ at: -1, n, date: g.date, wait }), hole = useRef<HTMLDivElement>(null);
  const move = (to: number) => {
    if (to >= STEPS.length) { setTour(null); return; }
    const { view, tab } = STEPS[to];
    if (view) goTab(view, tab);
    setTour(to);
  };
  const skip = () => { setTour(null); toast('안내를 마쳤습니다. 설정에서 다시 볼 수 있습니다.', 'ok'); };
  useEffect(() => {
    base.current = { at, n, date: g.date, wait };
    const root = document.documentElement;
    root.dataset.tourStep = s.spot;
    const f = requestAnimationFrame(() => document.querySelector(`main [data-tour=${s.spot}]`)?.scrollIntoView({ block: 'start' }));
    return () => { cancelAnimationFrame(f); delete root.dataset.tourStep; };
    // 단계가 바뀔 때의 상태를 기준으로 삼는다
  }, [at]); // eslint-disable-line
  // 강조할 곳만 밝게 남긴다. 스크롤과 화면 크기 변화를 따라가며, 클릭은 막지 않는다
  useEffect(() => {
    if (player) return;
    let f = 0, was = '';
    const follow = () => {
      f = requestAnimationFrame(follow);
      const el = hole.current; if (!el) return;
      const r = document.querySelector(`[data-tour=${s.spot}]`)?.getBoundingClientRect(), now = r ? [r.left - 6, r.top - 6, r.width + 12, r.height + 12].map(Math.round).join() : '';
      if (now === was && el.dataset.on !== undefined) return;
      was = now; el.dataset.on = r ? 'spot' : s.spot === 'hello' ? 'all' : 'off';
      const [x, y, w, h] = now ? now.split(',') : ['0', '0', '0', '0'];
      Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    };
    follow();
    return () => cancelAnimationFrame(f);
  }, [s, player]);
  // 안내한 일을 직접 해내면 다음 단계로 넘어간다
  useEffect(() => {
    const b = base.current;
    if (player || b.at !== at) return;
    if ((s.spot === 'list' && n > b.n) || (s.spot === 'mission' && wait > b.wait) || (s.spot === 'advance' && g.date !== b.date && !wait)) move(at + 1);
  });
  if (player) return null;
  return <>
    <div key={s.spot} ref={hole} className="tour-hole" aria-hidden="true" />
    <section className="tour" aria-label="튜토리얼" aria-live="polite">
      <div className="tour-who"><img src={`${import.meta.env.BASE_URL}ui/manager.webp`} alt="에이전시 운영 매니저" /></div>
      <div className="tour-say">
        <div className="tour-top"><span className="gold b">운영 매니저</span><span className="num sub small">{at + 1} / {STEPS.length}</span><span className="grow" /><button className="btn sm" onClick={skip}>튜토리얼 건너뛰기</button></div>
        <div className="tour-bar" aria-hidden="true">{STEPS.map((x, i) => <i key={x.spot} data-on={i <= at} />)}</div>
        <h2>{s.title}</h2>
        <p>{s.body.replace('{name}', g.agent.name)}</p>{s.todo && <p className="tour-todo">{s.todo}</p>}
        <div className="row"><span className="grow" />{at > 0 && <button className="btn" onClick={() => move(at - 1)}>이전</button>}<button className="btn pri" onClick={() => move(at + 1)}>{last ? '시작하기' : '다음'}</button></div>
      </div>
    </section>
  </>;
}
