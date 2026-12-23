/** 프롤로그 시네마틱 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameState } from '../engine/types';
import { fmtDate } from '../engine/util';
import { AgencyLogo } from './Brand';
import { endBgm, muteBgm, startBgm } from './prologueBgm';
import { endIntro, enterIntro } from './store';

const src = (f: string) => `${import.meta.env.BASE_URL}${f}.webp`;
const FILES = ['prologue/field', 'prologue/office', 'prologue/talent', 'prologue/contract', 'prologue/night', 'prologue/logo'];
let ready: Promise<unknown> | null = null;
/** 장면이 바뀔 때 깜빡이지 않도록 모든 그림을 먼저 받아 해독해 둔다. 새 게임 화면을 열 때 미리 부른다. */
export function preloadPrologue() {
  ready ??= Promise.all(FILES.map((f) => { const m = new Image(); m.src = src(f); return m.decode().catch(() => undefined); }));
  return ready;
}

/** 3초짜리 장면 다섯 개. 움직임은 모두 CSS 애니메이션이고, 게임 상태는 건드리지 않는다. */
const LENGTH = 15000;
const FADE = 1400;
const LINES = ['해 뜨기 전부터 공을 던지는 선수가 있다.', '작은 사무실에 오늘 첫 불이 켜졌다.', '아무도 모르는 이름을 수첩에 적는다.', '선수의 내일을 걸고 협상 테이블에 앉는다.', '2027년, 첫 계약을 따내러 갈 시간이다.'];
export function Intro({ g }: { g: GameState }) {
  const [phase, setPhase] = useState<'load' | 'play' | 'out'>('load');
  const [mute, setMute] = useState(false);
  const muted = useRef(false);
  const skip = useRef<HTMLButtonElement>(null);
  const leave = useCallback((fade: number) => { endBgm(fade); enterIntro(); setPhase('out'); }, []);
  useEffect(() => {
    skip.current?.focus();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { leave(0.1); return; }
    let on = true;
    // 연결이 느려도 4초 안에는 시작한다
    void Promise.race([preloadPrologue(), new Promise((r) => setTimeout(r, 4000))]).then(() => { if (on) setPhase((p) => (p === 'load' ? 'play' : p)); });
    return () => { on = false; };
  }, [leave]);
  useEffect(() => {
    if (phase === 'load') return;
    if (phase === 'play') startBgm(muted.current);
    const t = phase === 'play' ? setTimeout(() => leave(2.4), LENGTH) : setTimeout(endIntro, FADE);
    return () => clearTimeout(t);
  }, [phase, leave]);
  const a = g.agency;
  const toggle = () => { muted.current = !mute; muteBgm(!mute); setMute(!mute); };
  return (
    <div className={`intro ${phase === 'load' ? '' : 'play'} ${phase === 'out' ? 'out' : ''}`} role="dialog" aria-label="프롤로그" onKeyDown={(e) => { if (e.key === 'Escape' && phase !== 'out') leave(0.8); }}>
      <div className="ps s1"><div className="pic"><img src={src('prologue/field')} alt="" /><i className="sun" /></div></div>
      <div className="ps s2"><div className="pic"><img src={src('prologue/office')} alt="" /></div><i className="veil" />
        <div className="founder"><AgencyLogo a={a} size={104} /><p className="iname">{a.name}</p><p className="isub">{fmtDate(g.startDate)} 창립</p><p className="isub">대표 에이전트 <b>{g.agent.name}</b></p></div></div>
      <div className="ps s3"><div className="pic"><img src={src('prologue/talent')} alt="" /><img className="soft" src={src('prologue/talent')} alt="" /></div><i className="glint" /></div>
      <div className="ps s4"><div className="pic"><img src={src('prologue/contract')} alt="" /><img className="soft" src={src('prologue/contract')} alt="" /></div><i className="glint" /></div>
      <div className="ps s5"><div className="pic"><img src={src('prologue/night')} alt="" /></div><i className="dim" />
        <div className="plogo" style={{ '--logo': `url(${src('prologue/logo')})` } as React.CSSProperties}><img src={src('prologue/logo')} alt="BASEBALL AGENT 2027" /><i /></div></div>
      <div className="shade" />
      {LINES.map((t, n) => <p key={t} className="line" style={{ '--at': `${n * 3}s` } as React.CSSProperties}>{t}</p>)}
      {phase !== 'out' && <div className="ictl"><button className="btn" aria-pressed={mute} onClick={toggle}>{mute ? '소리 켜기' : '소리 끄기'}</button><button ref={skip} className="btn" onClick={() => leave(0.8)}>건너뛰기</button></div>}
    </div>
  );
}

