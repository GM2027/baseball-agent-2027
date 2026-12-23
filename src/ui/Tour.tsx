/** 운영 매니저가 안내하는 튜토리얼. 화면을 옮겨 가며 설명만 하고, 날짜·계약·자금은 플레이어가 직접 누를 때만 바뀐다. */
import { useEffect, useRef } from 'react';
import { clients } from '../engine/util';
import { go, setTour, toast, useApp, useGame, useRoute, type View } from './store';

/** spot은 밝게 남겨 둘 곳 (data-tour). 없는 이름이면 화면 전체를 어둡게 하거나 그대로 둔다 */
interface Step { spot: string; view?: View; title: string; body: string; todo?: string }
const STEPS: Step[] = [
  { spot: 'hello', view: 'home', title: '첫 출근을 환영합니다', body: '{name} 대표님, 반갑습니다. 에이전시 운영 매니저입니다. 선수와 계약하고, 구단과 협상해 받은 수수료로 회사를 키우는 것이 우리 일입니다. 제가 차례로 안내해 드릴게요.' },
  { spot: 'kpis', title: '자금과 활동력', body: '대표님이 늘 챙기셔야 할 숫자입니다. 영입 제안과 스카우팅에는 활동력이 들고, 활동력은 매주 월요일에 다시 찹니다. 자금이 바닥나면 문을 닫게 되니 함께 살펴봐 주세요.' },
  { spot: 'list', view: 'scout', title: '첫 선수 영입하기', body: '제가 추린 선수 명단입니다. 성공률은 선수가 원하는 조건을 그대로 맞췄을 때의 확률이에요. 앞으로 얼마나 클지는 저도 알 수 없으니 OVR, 나이, 성적, 스카우트 평가를 보고 판단해 주세요.', todo: '영입을 누르고 조건을 확인한 뒤 계약을 제안해 보세요.' },
  { spot: 'advance', title: '날짜 진행하기', body: '날짜는 이 버튼을 누르실 때만 지나갑니다. 새 제안이나 승인하실 일이 생기면 그날 멈추고 알려 드릴게요.', todo: '하루나 일주일을 진행해 보세요.' },
  { spot: 'inbox', view: 'home', title: '처리할 일 확인하기', body: '매달 1일의 운영비 결재, 광고 제안, 계약 만료 알림을 여기에 모아 두겠습니다. 승인이 필요한 일은 먼저 처리해 주셔야 날짜를 진행할 수 있습니다.' },
  { spot: 'nego', view: 'nego', title: '구단과 협상하기', body: '소속 선수에게 온 구단의 제안을 여기서 비교하고 고르시면 됩니다. 마지막 확인을 누르셔야 계약이 맺어지고, 계약금과 연봉의 일부가 수수료로 들어옵니다.' },
  { spot: 'grade', view: 'home', title: '세계 1위를 향해', body: '계약과 선수의 성적이 쌓이면 회사가 성장하고 순위가 오릅니다. 세계 1위까지 함께 가 보시죠. 제 안내가 다시 필요하시면 설정에서 불러 주세요.' },
];

export function Tour() {
  const g = useGame(), { tour } = useApp(), { player, view } = useRoute();
  const at = tour ?? 0, s = STEPS[at], last = at === STEPS.length - 1;
  const n = clients(g).length, base = useRef({ at: -1, n, date: g.date }), hole = useRef<HTMLDivElement>(null);
  const move = (to: number) => {
    if (to >= STEPS.length) { setTour(null); return; }
    const v = STEPS[to].view;
    if (v && v !== view) go(v);
    setTour(to);
  };
  const skip = () => { setTour(null); toast('안내를 마쳤습니다. 설정에서 다시 볼 수 있습니다.', 'ok'); };
  useEffect(() => {
    base.current = { at, n, date: g.date };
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
    if ((s.spot === 'list' && n > b.n) || (s.spot === 'advance' && g.date !== b.date)) move(at + 1);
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
