/** 새 게임 튜토리얼. 화면을 옮겨 가며 설명만 하고, 날짜·계약·자금은 플레이어가 직접 누를 때만 바뀐다. */
import { useEffect, useRef } from 'react';
import { clients } from '../engine/util';
import { go, setTour, useApp, useGame, useRoute, type View } from './store';

/** spot은 테두리로 강조할 곳 (styles.css의 data-tour-step) */
interface Step { spot: string; view?: View; title: string; body: string; todo?: string }
const STEPS: Step[] = [
  { spot: 'hello', view: 'home', title: '에이전트 첫날입니다', body: '선수와 에이전트 계약을 맺고, 구단과 협상해 받은 수수료로 회사를 키우는 게임입니다. 기본 흐름을 차례로 안내할게요.' },
  { spot: 'kpis', title: '자금과 활동력', body: '영입 제안과 스카우팅에는 활동력이 듭니다. 활동력은 매주 월요일에 다시 찹니다. 자금이 바닥나면 문을 닫게 되니 함께 살펴보세요.' },
  { spot: 'list', view: 'scout', title: '첫 선수 영입하기', body: '성공률은 선수가 원하는 조건을 그대로 맞췄을 때의 확률입니다. 앞으로 얼마나 클지는 보이지 않으니 OVR, 나이, 성적, 스카우트 평가를 보고 직접 판단해 보세요.', todo: '영입을 누르고 조건을 확인한 뒤 계약을 제안해 보세요.' },
  { spot: 'advance', title: '날짜 진행하기', body: '날짜는 이 버튼을 누를 때만 지나갑니다. 새 제안이나 승인할 일이 생기면 그날 자동으로 멈춥니다.', todo: '하루나 일주일을 진행해 보세요.' },
  { spot: 'inbox', view: 'home', title: '처리할 일 확인하기', body: '매달 1일의 운영비 결재, 광고 제안, 계약 만료 알림이 여기에 모입니다. 승인이 필요한 일은 먼저 처리해야 날짜를 진행할 수 있습니다.' },
  { spot: 'nego', view: 'nego', title: '구단과 협상하기', body: '소속 선수에게 온 구단의 제안을 여기서 비교하고 고릅니다. 마지막 확인을 눌러야 계약이 맺어지고, 계약금과 연봉의 일부가 수수료로 들어옵니다.' },
  { spot: 'grade', view: 'home', title: '세계 1위를 향해', body: '계약과 선수의 성적이 쌓이면 회사가 성장하고 순위가 오릅니다. 업적과 세계 1위에 도전해 보세요. 이 안내는 설정에서 다시 볼 수 있습니다.' },
];

export function Tour() {
  const g = useGame(), { tour } = useApp(), { player, view } = useRoute();
  const at = tour ?? 0, s = STEPS[at], last = at === STEPS.length - 1;
  const n = clients(g).length, base = useRef({ at: -1, n, date: g.date });
  const move = (to: number) => {
    if (to >= STEPS.length) { setTour(null); return; }
    const v = STEPS[to].view;
    if (v && v !== view) go(v);
    setTour(to);
  };
  useEffect(() => {
    base.current = { at, n, date: g.date };
    const root = document.documentElement;
    root.dataset.tourStep = s.spot;
    const f = requestAnimationFrame(() => document.querySelector(`main [data-tour=${s.spot}]`)?.scrollIntoView({ block: 'start' }));
    return () => { cancelAnimationFrame(f); delete root.dataset.tourStep; };
    // 단계가 바뀔 때의 상태를 기준으로 삼는다
  }, [at]); // eslint-disable-line
  // 안내한 일을 직접 해내면 다음 단계로 넘어간다
  useEffect(() => {
    const b = base.current;
    if (player || b.at !== at) return;
    if ((s.spot === 'list' && n > b.n) || (s.spot === 'advance' && g.date !== b.date)) move(at + 1);
  });
  if (player) return null;
  return <section className="tour" aria-label="튜토리얼" aria-live="polite">
    <div className="tour-top"><b>{s.title}</b><span className="num sub small">{at + 1} / {STEPS.length}</span></div>
    <p>{s.body}</p>{s.todo && <p className="gold">{s.todo}</p>}
    <div className="row">{!last && <button className="btn" onClick={() => setTour(null)}>건너뛰기</button>}<span className="grow" />{at > 0 && <button className="btn" onClick={() => move(at - 1)}>이전</button>}<button className="btn pri" onClick={() => move(at + 1)}>{last ? '시작하기' : '다음'}</button></div>
  </section>;
}
