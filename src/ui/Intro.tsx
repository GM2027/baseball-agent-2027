/** 프롤로그 시네마틱 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameState } from '../engine/types';
import { fmtDate } from '../engine/util';
import { AgencyLogo } from './Brand';
import { endBgm, loadVoice, muteBgm, startBgm } from './prologueBgm';
import { endIntro, enterIntro } from './store';

const src = (f: string) => `${import.meta.env.BASE_URL}${f}.webp`;
/** 음악의 화음이 바뀌는 때에 넘어가는 장면. fg는 앞쪽 인물이나 물체의 외곽선(원본 1672×941 좌표)이고, 배경보다 조금 더 움직여 깊이를 만든다. at은 fg가 커지는 중심, pan은 세로 화면에서 옮겨 가며 비추는 구간이다. */
const SCENES: { fg: string; at: string; bg: [number, number]; near: [number, number]; pan: [number, number] }[] = [
  { fg: '0,596 1672,596 1672,941 0,941', at: '50% 62%', bg: [1.02, 1.11], near: [1.02, 1.16], pan: [0.26, 0.5] },
  { fg: '340,50 300,62 262,100 255,165 236,185 238,240 224,262 222,300 232,380 262,470 300,540 345,590 385,625 403,655 380,690 378,730 395,790 350,860 303,941 867,941 832,890 772,800 702,700 642,650 610,640 607,580 587,560 562,500 548,462 610,464 700,472 740,487 780,498 815,492 825,486 900,507 1000,537 1100,567 1160,582 1200,577 1209,545 1197,523 1130,510 1000,488 880,463 822,453 822,430 790,418 765,406 720,378 620,333 560,313 480,291 460,278 430,264 438,245 437,205 502,186 502,174 470,153 435,128 420,83 385,53', at: '27% 52%', bg: [1.03, 1.09], near: [1.04, 1.15], pan: [0.34, 0.15] },
  { fg: '0,445 22,440 55,425 150,345 165,310 174,280 190,283 215,305 270,323 312,358 329,401 175,457 160,365 76,465 76,560 74,664 108,664 111,592 120,548 135,538 150,575 165,546 180,585 190,553 208,553 206,590 223,594 224,658 460,642 800,618 880,600 990,589 1100,587 1672,641 1672,941 0,941', at: '12% 99%', bg: [1.1, 1.03], near: [1.14, 1.035], pan: [0.45, 0.85] },
  { fg: '0,770 60,600 73,550 120,478 200,408 305,368 338,325 333,240 329,190 358,130 430,97 520,99 592,128 637,180 642,230 622,270 601,290 606,330 592,374 627,393 652,440 670,499 691,504 699,545 737,569 747,640 760,658 795,627 981,670 905,778 920,745 990,768 1130,768 1172,833 1195,812 1350,818 1422,898 1450,863 1672,868 1672,941 0,941', at: '27% 85%', bg: [1.02, 1.08], near: [1.03, 1.14], pan: [0.22, 0.6] },
  { fg: '1402,0 1393,60 1413,100 1388,150 1358,163 1368,202 1398,216 1403,240 1428,290 1468,340 1478,366 1528,379 1533,401 1478,420 1398,470 1363,520 1348,600 1308,665 1278,634 1238,631 1198,664 1163,690 1143,720 1133,790 1143,816 1108,850 1083,900 1088,941 1672,941 1672,0', at: '96% 55%', bg: [1.02, 1.1], near: [1.02, 1.15], pan: [0.24, 0.7] },
  { fg: '878,90 903,83 920,56 992,66 1002,88 1034,83 1012,230 1017,263 1047,288 1062,320 1067,358 1087,400 1092,440 1107,500 1097,600 1087,650 1077,760 1087,830 1092,941 833,941 843,850 873,770 863,640 828,560 826,500 838,430 843,380 863,320 878,280 903,260 913,235', at: '57% 64%', bg: [1.12, 1.03], near: [1.18, 1.045], pan: [0.61, 0.61] },
];
const mask = (fg: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1672 941" preserveAspectRatio="none"><filter id="f" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="2.5"/></filter><polygon filter="url(#f)" points="${fg}"/></svg>`)}")`;
const FILES = [...SCENES.map((_, n) => `prologue/p${n + 1}`), 'prologue/logo'];
let ready: Promise<unknown> | null = null;
/** 장면이 바뀔 때 깜빡이지 않도록 모든 그림을 먼저 받아 해독해 둔다. 새 게임 화면을 열 때 미리 부른다. */
export function preloadPrologue() {
  ready ??= Promise.all(FILES.map((f) => { const m = new Image(); m.src = src(f); return m.decode().catch(() => undefined); }));
  void loadVoice();
  return ready;
}

/** 49초. 화면은 모두 CSS 애니메이션이고, 시각은 voice.mp3의 낭독과 음악에서 잰 값이다. 게임 상태는 건드리지 않는다. */
const LENGTH = 49000;
/** 장면이 시작되는 시각(초). 마지막은 화면이 어두워지고 로고가 나오는 시각 */
const AT = [0, 7, 15, 22, 28.4, 33.2, 44.4];
const FADE = 1400;
/** [나타나는 시각, 사라지는 시각, 자막]. 낭독이 시작되기 0.1초 전에 나타난다 */
const LINES: [number, number, string][] = [
  [1.2, 3.7, '세상을 놀라게 할 재능은,'],
  [3.9, 6.6, '언제나 어딘가에 존재한다.'],
  [8.4, 11.8, '하지만 그 가능성을 알아보는 사람은,'],
  [12.1, 14.4, '많지 않다.'],
  [15.8, 17.9, '2027년.'],
  [18.3, 21.7, '작은 사무실에서 시작되는 당신의 도전.'],
  [22.7, 24.4, '수많은 선수와,'],
  [24.6, 27.8, '세상을 움직이는 계약들.'],
  [29.2, 33.1, '당신의 선택이 한 선수의 미래를 바꾸고,'],
  [33.7, 37.9, '야구의 새로운 역사를 만들어 간다.'],
  [39.9, 41.6, '이제,'],
  [41.9, 44.5, '당신의 이야기가 시작됩니다.'],
  [45.8, 99, '베이스볼 에이전트 2027.'],
];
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
      {SCENES.map((c, n) => { const v = { '--at': `${AT[n]}s`, '--d': `${AT[n + 1] - AT[n]}s`, '--b0': c.bg[0], '--b1': c.bg[1], '--n0': c.near[0], '--n1': c.near[1], '--p0': c.pan[0], '--p1': c.pan[1], '--o': c.at } as React.CSSProperties, m = mask(c.fg); return (
        <div key={n} className="ps" style={v}><div className="pic"><img src={src(`prologue/p${n + 1}`)} alt="" /><img className="near" src={src(`prologue/p${n + 1}`)} alt="" style={{ maskImage: m, WebkitMaskImage: m }} /></div>
          {n === 2 && <div className="founder"><AgencyLogo a={a} size={56} /><div><p className="iname">{a.name}</p><p className="isub">{fmtDate(g.startDate)} 창립, 대표 에이전트 {g.agent.name}</p></div></div>}</div>); })}
      <div className="shade" /><i className="dim" />
      <div className="plogo" style={{ '--logo': `url(${src('prologue/logo')})` } as React.CSSProperties}><img src={src('prologue/logo')} alt="BASEBALL AGENT 2027" /><i /></div>
      {LINES.map(([at, to, t]) => <p key={t} className="line" style={{ '--at': `${at}s`, '--to': `${to}s` } as React.CSSProperties}>{t}</p>)}
      {phase !== 'out' && <div className="ictl"><button className="btn" aria-pressed={mute} onClick={toggle}>{mute ? '소리 켜기' : '소리 끄기'}</button><button ref={skip} className="btn" onClick={() => leave(0.8)}>건너뛰기</button></div>}
    </div>
  );
}

