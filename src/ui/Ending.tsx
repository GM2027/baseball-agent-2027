/** 멀티 엔딩: 약 50초의 시네마틱, 커리어 결산, 엔딩 컬렉션, 은퇴와 승계 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { EndingId, Face, Finale, Player } from '../engine/types';
import { fmtDate, won } from '../engine/util';
import { ENDING_IDS, ENDINGS, endingSteps, finale, handBlock, handOver, heirs, nameHeir, retire } from '../engine/endings';
import { GRADES } from '../engine/legacy';
import { AgencyLogo } from './Brand';
import { Confirm, Modal, Panel, type Ask } from './parts';
import { Portrait } from './Portrait';
import { act, download, exitGame, safeCopy, toast, useGame } from './store';
import { endPad, mutePad, startPad } from './pad';
import { span } from './Legacy';

const url = (f: string) => `${import.meta.env.BASE_URL}${f}.webp`;
const asPlayer = (f: Face) => f as unknown as Player;

/* ---------- 열린 엔딩의 보관: 저장을 지워도 이 브라우저에 남는다 ---------- */
const KEY = 'ba27:endings', MAX = 40;
export const album = (): Finale[] => { try { const l = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Finale[]; return Array.isArray(l) ? l.filter((x) => x?.id && ENDINGS[x.id]) : []; } catch { return []; } };
/** 같은 커리어의 같은 엔딩은 한 번만 남긴다 */
export function keep(f: Finale) {
  const l = album(); if (!f.id || l.some((x) => x.gid === f.gid && x.id === f.id && x.d === f.d)) return;
  for (const drop of [0, 10, 30]) try { localStorage.setItem(KEY, JSON.stringify([f, ...l].slice(0, MAX - drop))); return; } catch { /* 공간이 모자라면 오래된 것부터 줄인다 */ }
}

/* ---------- 시네마틱 ---------- */
interface Shot { t: number; img?: string; at?: string; body: ReactNode }
function shots(f: Finale): Shot[] {
  const won1 = f.honors.reduce((n, [, v]) => n + v, 0), fam = <><p className="lg-cap">함께 걸어온 사람들</p><p className="lg-name">선수 {f.people}명</p></>;
  return [
    { t: 5, body: <><p className="lg-year">{f.from.slice(0, 4)}</p><p>{f.agency}의 이야기가 시작된 해</p></> },
    { t: 5, img: 'office/0', body: <><p className="lg-cap">{fmtDate(f.from)}</p><p className="lg-name">작은 사무실</p><p>책상 하나와 전화기 한 대에서 시작했다.</p></> },
    { t: 5, img: 'news/sign', body: f.first ? <><p className="lg-cap">{fmtDate(f.first.d)}, 첫 계약</p><p className="lg-name">{f.first.name}</p><p>처음으로 우리를 믿어 준 선수.</p></> : <><p className="lg-cap">첫 계약을 기다리던 날들</p><p className="lg-name">{f.ceo}</p></> },
    { t: 5, img: 'news/draft', body: f.pros ? <><p className="lg-cap">프로의 문을 연 선수</p><p className="lg-name">{f.pros}명</p><p>이름이 불리던 순간을 함께했다.</p></> : fam },
    { t: 5, img: 'news/jersey', body: f.top ? <><p className="lg-cap">가장 큰 계약</p><p className="lg-name">{won(f.top.v)}</p><p>{f.top.name}, {f.top.team} {f.top.y}년</p></> : <><p className="lg-cap">누적 계약 총액</p><p className="lg-name">{won(f.total)}</p></> },
    { t: 5, img: 'news/gala', body: won1 || f.wins ? <><p className="lg-cap">시상대에 오른 날들</p><p className="lg-name">{f.wins ? `올해의 에이전트 ${f.wins}회` : `선수 수상 ${won1}회`}</p>{f.wins > 0 && won1 > 0 && <p>소속 선수의 수상 {won1}회</p>}</> : <><p className="lg-cap">회사의 성장</p><p className="lg-name">{GRADES[f.grade].name}</p></> },
    { t: 5, img: f.abroad ? 'news/airport' : 'news/brief', body: f.abroad ? <><p className="lg-cap">바다를 건넌 선수</p><p className="lg-name">{f.abroad}명</p></> : <><p className="lg-cap">{span(f.from, f.d)} 동안</p><p className="lg-name">명성 {f.rep}</p></> },
  ];
}
/** 전용 이미지 10초 뒤에 제목과 문구가 나온다 */
const LAST = 16;
function Final({ f }: { f: Finale & { id: EndingId } }) {
  const E = ENDINGS[f.id], [bad, setBad] = useState(false);
  return <div className="ed-shot" data-end={f.id}>
    {!bad && <img className="ed-img" src={url(`ending/${E.img}`)} alt="" onError={() => setBad(true)} />}<i className="ed-light" />
    {f.id === 'mentor' && f.kids.length > 0 && <div className="ed-kids">{f.kids.slice(-6).map((k, i) => <span key={i} style={{ '--i': i } as CSSProperties}><Portrait p={asPlayer(k.face)} size={84} /><small>{k.name}</small></span>)}</div>}
    {f.id === 'successor' && f.heir && <div className="ed-pair"><span>{f.ceo}</span><i>→</i><span>{f.heir}</span></div>}
    <div className="ed-title"><p>{f.from.slice(0, 4)}~{f.d.slice(0, 4)}, {f.agency}</p><h2>{E.name}</h2><blockquote>{E.line}</blockquote></div>
  </div>;
}
export function Film({ f, foot, onClose }: { f: Finale & { id: EndingId }; foot: ReactNode; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null), list = shots(f), [mute, setMute] = useState(false);
  const [n, setN] = useState(() => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 99 : 0)), film = n <= list.length;
  useEffect(() => { if (box.current && !box.current.open) box.current.showModal(); const m = new Image(); m.src = url(`ending/${ENDINGS[f.id].img}`); }, [f.id]);
  useEffect(() => { if (!film) { endPad(2.5); return; } startPad(f.id); }, [film, f.id]);
  useEffect(() => () => endPad(0.6), []);
  useEffect(() => { if (!film) { box.current?.scrollTo(0, 0); return; } const t = setTimeout(() => setN((x) => x + 1), (n < list.length ? list[n].t : LAST) * 1000); return () => clearTimeout(t); }, [n, film, list.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = list[n];
  return <dialog ref={box} className="lg-end" aria-label={`엔딩, ${ENDINGS[f.id].name}`} onCancel={(e) => { e.preventDefault(); if (film) setN(99); else onClose(); }}>
    {film ? <div className="lg-film">{s ? <div className="lg-shot ed-cut" key={n}>{s.img && <img src={url(s.img)} alt="" />}<div className="lg-say">{s.body}</div></div> : <Final f={f} />}
      <div className="ed-ctl"><button className="btn" aria-pressed={mute} onClick={() => { mutePad(!mute); setMute(!mute); }}>{mute ? '소리 켜기' : '소리 끄기'}</button><button className="btn" onClick={() => setN(99)}>건너뛰기</button></div></div>
      : <Book f={f} foot={foot} replay={() => setN(0)} />}
  </dialog>;
}

/* ---------- 커리어 결산 ---------- */
const facts = (f: Finale): [string, string][] => [
  ['설립일', fmtDate(f.from)], ['운영 기간', span(f.from, f.d)], ['최종 성장 단계', GRADES[f.grade].name], ['최종 명성', `${f.rep}`], ['누적 관리 선수', `${f.people}명`], ['프로 진출', `${f.pros}명`], ['해외 진출', `${f.abroad}명`],
  ['누적 계약 총액', won(f.total)], ['누적 수익', won(f.income)], ['최고액 계약', f.top ? `${won(f.top.v)}, ${f.top.name}` : '없음'], ['올해의 에이전트', `${f.wins}회`], ['보유 자산', won(f.cash)],
];
function Book({ f, foot, replay }: { f: Finale & { id: EndingId }; foot: ReactNode; replay: () => void }) {
  const E = ENDINGS[f.id];
  return <div className="lg-book ed-book" data-end={f.id}><header style={{ backgroundImage: `linear-gradient(#070d1866, #070d18), url(${url(`ending/${E.img}`)})` }}><AgencyLogo a={{ name: f.agency, logo: f.logo, color: f.color }} size={84} /><p className="lg-cap">{f.agency}, {fmtDate(f.d)}</p><h2>{E.name}</h2><blockquote>{E.line}</blockquote></header>
    <dl className="lg-facts">{facts(f).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    {f.best && <section><h3>가장 성공한 선수</h3><div className="lg-best">{f.best.face && <Portrait p={asPlayer(f.best.face)} size={112} />}<div><b>{f.best.name}</b><p className="sub">{f.best.pos}, 최고 OVR {f.best.peak}, 우리 회사와 {f.best.seasons ? `${f.best.seasons}시즌` : '함께하는 첫 시즌'}{f.best.awards ? `, 함께한 동안 수상 ${f.best.awards}회` : ''}</p></div></div></section>}
    <section><h3>소속 선수 수상 기록</h3><dl className="lg-honor">{f.honors.map(([k, v]) => <div key={k}><dd className="num">{v}</dd><dt>{k}</dt></div>)}</dl></section>
    <section><h3>이 커리어에서 연 엔딩</h3><p>{f.got.map((x) => ENDINGS[x].name).join(', ')}</p></section>
    <section><h3>에이전시 연혁</h3><ol className="lg-time">{f.time.map((t, i) => <li key={i}><span className="num sub">{t.date.slice(0, 7).replace('-', '.')}</span><span>{t.text}</span></li>)}</ol></section>
    <footer><div className="row" style={{ justifyContent: 'center', flexWrap: 'wrap' }}><button className="btn" onClick={() => void saveCard(f)}>결과 이미지 저장</button><button className="btn" onClick={replay}>영상 다시 보기</button></div>{foot}</footer></div>;
}
const pic = (src: string) => new Promise<HTMLImageElement | null>((ok) => { const m = new Image(); m.onload = () => ok(m); m.onerror = () => ok(null); m.src = src; });
/** 결산을 1080×1350 이미지로 만든다. 그림을 못 읽으면 어두운 바탕에 글자만 쓴다 */
async function saveCard(f: Finale & { id: EndingId }) {
  try {
    const E = ENDINGS[f.id], c = document.createElement('canvas'), W = c.width = 1080, H = c.height = 1350, x = c.getContext('2d')!, font = getComputedStyle(document.body).fontFamily, m = await pic(url(`ending/${E.img}`));
    x.fillStyle = '#070d18'; x.fillRect(0, 0, W, H);
    if (m) x.drawImage(m, 0, 0, W, (W * m.height) / m.width);
    const g = x.createLinearGradient(0, 260, 0, 620); g.addColorStop(0, '#070d1800'); g.addColorStop(1, '#070d18'); x.fillStyle = g; x.fillRect(0, 260, W, H);
    const put = (t: string, px: number, y: number, col: string, wgt = 400, left = 64, max = W - 128) => { x.fillStyle = col; x.font = `${wgt} ${px}px ${font}`; x.fillText(t, left, y, max); };
    put(`${f.agency}, ${f.from.slice(0, 4)}~${f.d.slice(0, 4)}`, 32, 560, '#e3cb92', 600); put(E.name, 76, 648, '#f4f1ea', 800);
    x.font = `400 28px ${font}`; let line = '', y = 704;
    for (const w of E.line.split(' ')) { if (x.measureText(`${line} ${w}`).width > W - 128) { put(line, 28, y, '#c9d3e0'); line = w; y += 40; } else line = line ? `${line} ${w}` : w; }
    put(line, 28, y, '#c9d3e0');
    facts(f).forEach(([k, v], i) => { const left = 64 + (i % 2) * 488, top = 832 + Math.floor(i / 2) * 78; put(k, 22, top, '#8fa0b5', 400, left, 450); put(v, 31, top + 38, '#f4f1ea', 700, left, 450); });
    put(`대표 ${f.ceo}${f.heir ? `, 후임 ${f.heir}` : ''}`, 24, 1304, '#8fa0b5'); x.textAlign = 'right'; put('BASEBALL AGENT 2027', 24, 1304, '#8fa0b5', 700, W - 64, 400);
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png')); if (!b) throw new Error('이미지를 만들지 못했습니다.');
    download(`${`${f.agency}_${E.name}`.replace(/[\\/:*?"<>|\s]+/g, '_')}.png`, b, 'image/png');
  } catch (e) { toast((e as Error).message, 'bad'); }
}

/* ---------- 게임 안에서 ---------- */
/** 막 열린 엔딩. 자동 백업을 남기고 보여 준다 */
export function LiveEnding({ id, done }: { id: EndingId; done: () => void }) {
  const g = useGame(), [f] = useState(() => finale(g, id) as Finale & { id: EndingId }), once = useRef(false);
  useEffect(() => { if (once.current) return; once.current = true; keep(f); if (!g.gameOver) void safeCopy(`엔딩 “${ENDINGS[id].name}” 때`); }, [f, g, id]);
  return <Film f={f} onClose={done} foot={<><p className="sub">{g.gameOver ? '이 커리어의 기록은 엔딩 컬렉션에 남습니다.' : '기록은 여기서 끝나지 않습니다. 지금 회사 그대로 계속 운영할 수 있습니다.'}</p><button className="btn pri big" onClick={done}>{g.gameOver ? '다음으로' : '계속 운영하기'}</button></>} />;
}
/** 은퇴했거나 폐업한 뒤 고르는 다음 길 */
export function Over() {
  const g = useGame(), id = g.endings?.over, [film, setFilm] = useState(false), [pick, setPick] = useState('');
  if (film && id) return <Film f={finale(g, id) as Finale & { id: EndingId }} onClose={() => setFilm(false)} foot={<button className="btn pri big" onClick={() => setFilm(false)}>닫기</button>} />;
  return <Modal label={id === 'retirement' ? '은퇴' : '폐업'} narrow onClose={() => undefined}><div className="dbody"><h2>{id === 'retirement' ? '에이전트 은퇴' : '에이전시 폐업'}</h2><p>{g.gameOver}</p>
    {id === 'retirement' && <div><h3 style={{ marginBottom: 6 }}>후계자로 이어 하기</h3><p className="sub small" style={{ marginBottom: 8 }}>회사의 자금, 직원, 선수 계약, 명성과 기록을 그대로 이어받습니다.</p><div className="asks">{heirs(g).map((h) => <button key={h.id} aria-pressed={pick === h.id} className={pick === h.id ? 'on' : ''} onClick={() => setPick(h.id)}><b>{h.name}</b><span className="sub small">{h.k}, {h.age}세</span></button>)}</div></div>}
    <p className="sub">새 커리어를 시작하거나 이전 저장을 불러올 수 있습니다.{id && ' 직전 상태는 설정의 자동 백업에 있습니다.'}</p></div>
    <div className="dfoot" style={{ flexWrap: 'wrap' }}>{id && <button className="btn" onClick={() => setFilm(true)}>결산 다시 보기</button>}<button className="btn" onClick={() => void exitGame(true)}>시작화면으로</button><button className={`btn ${pick ? '' : 'pri'}`} onClick={() => void exitGame(true, true)}>새 커리어</button>{pick && <button className="btn pri" onClick={() => act((s) => { const r = nameHeir(s, pick); return r.ok ? handOver(s) : r; })}>이 사람으로 이어 하기</button>}</div></Modal>;
}

const Card = ({ id, on, children }: { id: EndingId; on: boolean; children?: ReactNode }) => { const [bad, setBad] = useState(false); return <li data-on={on}>{on && !bad ? <img src={url(`ending/${ENDINGS[id].img}`)} alt="" loading="lazy" decoding="async" width={320} height={180} onError={() => setBad(true)} /> : <span className="ed-lock" aria-hidden="true">{on ? ENDINGS[id].name : '?'}</span>}<div><b>{ENDINGS[id].name}</b><p className="sub small">{ENDINGS[id].how}</p>{children}</div></li>; };
/** 업적 화면의 엔딩 칸: 조건과 진행, 다시 보기, 후계자, 은퇴 */
export function EndingPanel() {
  const g = useGame(), got = g.endings?.got ?? {}, [film, setFilm] = useState<EndingId | null>(null), [ask, setAsk] = useState<Ask | null>(null), [pickHeir, setPickHeir] = useState(false), heir = g.endings?.heir, why = handBlock(g);
  const saved = film && album().find((x) => x.gid === g.id && x.id === film);
  return <><Panel title="엔딩" extra={<span className="sub small">{Object.keys(got).length} / {ENDING_IDS.length}</span>} flush>
    <ul className="ed-list">{ENDING_IDS.map((id) => <Card key={id} id={id} on={!!got[id]}>{got[id] ? <div className="row"><span className="gold small">{fmtDate(got[id]!)}</span><button className="btn sm" onClick={() => setFilm(id)}>다시 보기</button></div> : <p className="small num">{endingSteps(g, id).map(([k, v, n]) => `${k} ${v}/${n}`).join(', ')}</p>}</Card>)}</ul></Panel>
    <Panel title="승계와 은퇴"><div className="stack"><div className="row"><div className="grow">후계자 <b>{heir ? `${heir.name}` : '없음'}</b>{heir && <span className="sub small"> {heir.k}, {heir.age}세</span>}</div><button className="btn sm" onClick={() => setPickHeir(true)}>{heir ? '바꾸기' : '지정하기'}</button></div>
      <p className="sub small">{why ?? '지금 회사를 넘길 수 있습니다. 넘기면 새 대표로 계속 운영합니다.'}</p>
      <div className="row"><button className="btn" disabled={!!why} onClick={() => setAsk({ title: `${heir!.name} 대표에게 회사를 넘길까요?`, body: '대표가 바뀌고 엔딩이 재생됩니다. 자금, 직원, 선수 계약, 명성과 기록은 그대로 유지되며 새 대표로 계속 운영합니다. 직전 상태를 자동으로 백업합니다.', yes: '회사 넘기기', run: () => void safeCopy('회사를 넘기기 전').then(() => act(handOver)) })}>회사 넘기기</button>
        <button className="btn danger" onClick={() => setAsk({ title: '에이전트 생활을 마칠까요?', body: `${g.agent.name} 대표의 커리어가 끝나고 엔딩이 재생됩니다. 그 뒤에 후계자로 이어 하거나 새 커리어를 시작할 수 있습니다. 직전 상태를 자동으로 백업합니다.`, yes: '은퇴하기', danger: true, run: () => void safeCopy('은퇴하기 전').then(() => act(retire, { silent: true })) })}>은퇴하기</button></div></div></Panel>
    {pickHeir && <Modal label="후계자 지정" narrow onClose={() => setPickHeir(false)}><div className="dhead"><h2 className="grow">후계자 지정</h2><button className="btn" onClick={() => setPickHeir(false)}>닫기</button></div><div className="dbody"><p className="sub">지정만으로는 경영이 바뀌지 않습니다. 비용은 없습니다.</p><div className="asks">{heirs(g).map((h) => <button key={h.id} onClick={() => { act((s) => nameHeir(s, h.id)); setPickHeir(false); }}><b>{h.name}</b><span className="sub small">{h.k}, {h.age}세</span></button>)}{heir && <button onClick={() => { act((s) => nameHeir(s, null)); setPickHeir(false); }}><b>지정 취소</b><span className="sub small">후계자를 비워 둡니다</span></button>}</div></div></Modal>}
    <Confirm ask={ask} onClose={() => setAsk(null)} />
    {film && <Film f={(saved || finale(g, film)) as Finale & { id: EndingId }} onClose={() => setFilm(null)} foot={<button className="btn pri big" onClick={() => setFilm(null)}>닫기</button>} />}</>;
}
/** 시작 화면의 엔딩 컬렉션: 지금까지의 모든 커리어에서 연 엔딩 */
export function Collection({ onClose }: { onClose: () => void }) {
  const [l] = useState(album), [film, setFilm] = useState<Finale | null>(null), got = new Set(l.map((x) => x.id));
  return <Modal label="엔딩 컬렉션" onClose={onClose}><div className="dhead"><h2 className="grow">엔딩 컬렉션 <span className="sub small num">{got.size} / {ENDING_IDS.length}</span></h2><button className="btn" onClick={onClose}>닫기</button></div><div className="dbody">
    <ul className="ed-list wide">{ENDING_IDS.map((id) => <Card key={id} id={id} on={got.has(id)}>{l.filter((x) => x.id === id).slice(0, 5).map((x) => <div key={x.gid + x.d} className="row" style={{ flexWrap: 'nowrap' }}><span className="grow small">{x.agency}, {x.d.slice(0, 4)}년</span><button className="btn sm" onClick={() => setFilm(x)}>다시 보기</button></div>)}</Card>)}</ul></div>
    {film && <Film f={film as Finale & { id: EndingId }} onClose={() => setFilm(null)} foot={<button className="btn pri big" onClick={() => setFilm(null)}>닫기</button>} />}</Modal>;
}
export const hasAlbum = () => album().length > 0;
