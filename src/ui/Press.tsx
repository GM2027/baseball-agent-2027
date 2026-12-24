/** 언론 대응 상세와 기자회견 화면 */
import { useEffect, useRef, useState } from 'react';
import type { Press } from '../engine/types';
import { teamName } from '../engine/data/teams';
import { PRESS } from '../engine/data/press';
import { clubLevel, clubRel } from '../engine/desk';
import { actPress, answer, attendees, mediaName, mediaOf, pressActs, pressAt, questions, reaction } from '../engine/press';
import { diffDays, fmtDate } from '../engine/util';
import { AgencyLogo } from './Brand';
import { pressPic } from '../engine/data/visuals';
import { SceneBanner } from './Art';
import { Due, People } from './Desk';
import { Portrait } from './Portrait';
import { play } from './sound';
import { act, useGame } from './store';

const TONE = { '확인된 사실': 'good', '공식 발표': 'gold', '언론의 추측': 'bad' } as const;
export function PressDetail({ y }: { y: Press }) {
  const g = useGame(), p = g.players[y.pid], [room, setRoom] = useState(!!y.conf && !y.end), v = mediaOf(g);
  const run = (a: Parameters<typeof actPress>[2]) => { const r = act((s) => actPress(s, y.id, a)); if (a === 'conf' && r?.ok) setRoom(true); };
  return <article className="stack">
    <SceneBanner pic={pressPic(y)}><span className="nmeta"><span className="tag">{PRESS[y.k].name}</span><span className={`tag ${TONE[y.b]}`}>{y.b}</span><Due g={g} to={y.end ? null : y.due} /></span><h3>{y.t}</h3></SceneBanner>
    <People p={p} team={y.tid} />
    <p>{y.x}</p>
    <dl className="wk-kv">{([['취재 요청일', fmtDate(y.d)], ['답변 기한', y.end ? '종료' : `${fmtDate(y.due)} (${diffDays(g.date, y.due)}일 남음)`], ['언론 평가', `${Math.round(v)}, ${mediaName(v)}`], ...(y.tid ? [['구단 관계', `${teamName(y.tid)} ${Math.round(clubRel(g, y.tid))}, ${clubLevel(clubRel(g, y.tid))}`]] : [])] as [string, string][]).map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl>
    {y.end ? <><p className="mdone"><b>결과</b><span>{y.res}</span></p>{y.art && <p className="mdone"><b>{y.art.t}</b><span>{y.art.x}</span></p>}</>
      : y.conf ? <button className="btn pri" onClick={() => setRoom(true)}>기자회견 이어서 하기</button>
        : <div className="asks">{pressActs(g, y).map((a) => <button key={a.id} className={a.primary ? 'on' : ''} disabled={!!a.block} onClick={() => run(a.id)}><b>{a.label}</b><span className="sub small">{a.block ?? a.hint}</span></button>)}</div>}
    {room && <Room id={y.id} onClose={() => setRoom(false)} />}
  </article>;
}

/** 기자회견장. 대형 FA와 해외 진출은 긴 연출을 쓴다. 닫아도 답한 데까지 저장된다 */
function Room({ id, onClose }: { id: string; onClose: () => void }) {
  const g = useGame(), y = pressAt(g, id), ref = useRef<HTMLDialogElement>(null), [said, setSaid] = useState<{ q: number; n: number } | null>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); play('open'); return () => d?.close(); }, []);
  if (!y || !y.conf) return null;
  const p = g.players[y.pid], l = questions(y), at = said ? said.q : y.conf.length, q = l[at], line = said && said.n >= 0 ? l[said.q].a[said.n][1] : said ? '그 질문에는 답변을 보류하겠습니다.' : '';
  const reply = (n: number) => { const k = y.conf!.length, r = act((s) => answer(s, id, n), { silent: true }); if (r?.ok) { setSaid({ q: k, n }); play('tick'); } };
  return <dialog ref={ref} className="room" data-big={!!y.big} aria-label="기자회견" onCancel={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); }}>
    <img className="room-bg" src={`${import.meta.env.BASE_URL}news/press.webp`} alt="" />
    <i className="room-flash" key={`${at}${!!said}`} aria-hidden="true" />
    <header><AgencyLogo a={g.agency} size={44} /><div className="grow"><b>{p.name} {PRESS[y.k].name} 기자회견</b><span className="small">참석: {attendees(g, y).join(', ')}</span></div><button className="btn sm" onClick={onClose}>닫기</button></header>
    <div className="room-body">
      {!said && !q ? <div className="room-end"><p className="gold small">최종 기사</p><h2>{y.art?.t}</h2><p>{y.art?.x}</p><p className="sub small">{y.res}</p><button className="btn pri" onClick={onClose}>회견 마치기</button></div>
        : <>
          <div className="room-man"><Portrait p={p} size={84} /><div><p className="small gold">질문 {at + 1}/{l.length}</p><h2>{q.q}</h2></div></div>
          {said ? <div className="room-say" aria-live="polite"><p className="room-line">“{line}”</p><p className="sub small">{reaction(p, y, said.q, said.n)}</p><button className="btn pri" autoFocus onClick={() => setSaid(null)}>{y.end ? '기사 보기' : '다음 질문'}</button></div>
            : <div className="asks">{q.a.map(([t, x], n) => <button key={x} onClick={() => reply(n)}><b>{t}</b><span className="small">“{x}”</span></button>)}<button onClick={() => reply(-1)}><b>답변 보류</b><span className="sub small">언론 평가가 조금 내려갑니다</span></button></div>}
        </>}
    </div>
  </dialog>;
}
