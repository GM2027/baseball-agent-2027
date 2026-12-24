/** 해외파의 국내 복귀: 자격 안내, 복귀 업무, 해외 탭의 선수 목록 */
import { useState } from 'react';
import type { HomeCase, Player } from '../engine/types';
import { teamName } from '../engine/data/teams';
import { actHome, askHome, askHomeBlock, compText, HOME_STEPS, homeActs, homeClubs, homeDue, homeMen, homeNote, homeOf, homePic, homeStage, homeStep, type HomeAct } from '../engine/homecoming';
import { activeNeg } from '../engine/negotiation';
import { homeParts, homeRule, TRIPS, type HomeStatus } from '../engine/trip';
import { diffDays, fmtDate, fmtShort } from '../engine/util';
import { SceneBanner } from './Art';
import { Due, openWork, People, Steps } from './Desk';
import { Confirm, Panel, PLink, Team, type Ask } from './parts';
import { act, closePlayer, go, goTab, useGame } from './store';

const TONE: Record<HomeStatus, string> = { '복귀 가능': 'good', '원소속 구단 협상 필요': 'gold', '신인 드래프트 참가 필요': 'gold', '복귀 유예기간': 'bad', '해외 계약 진행 중': '' };
/** 남은 날을 읽기 쉽게 */
const span = (n: number) => (n >= 365 ? `${Math.floor(n / 365)}년 ${n % 365 ? `${n % 365}일` : ''}`.trim() : `${n}일`);

/** 선수 화면의 국내 복귀 자격 */
export function HomeInfo({ p }: { p: Player }) {
  const g = useGame(), r = homeRule(g, p);
  if (!r) return p.trip?.back ? <div><h3>해외 진출 이력</h3><p><b>{TRIPS[p.trip.k].name}</b> <span className="sub">{fmtDate(p.trip.d)} 진출, {fmtDate(p.trip.back)} 국내 복귀</span></p></div> : null;
  const t = r.t, away = r.status === '해외 계약 진행 중', ban = t.k === 'direct' && !t.free && !r.picked;
  const rows: [string, React.ReactNode][] = [
    ['해외 진출 유형', <>{TRIPS[t.k].name}{t.est && <span className="sub small"> (남은 기록으로 확인)</span>}</>], ['국내 원소속 구단', t.from ? <Team id={t.from} /> : '없음'],
    ['해외 계약 만료일', <>{fmtDate(r.end)}{!away && <span className="sub small"> 종료</span>}</>], ['국내 복귀 가능일', <>{!away && r.open <= g.date ? '지금 가능' : fmtDate(r.open)}{r.draft && <span className="sub small"> 이후 드래프트</span>}</>],
    ['잔여 유예기간', !ban ? '없음' : away ? '계약 종료일부터 2년' : r.left ? span(diffDays(g.date, r.open)) : '끝남'], ['보류권 보유 구단', r.holder ? <Team id={r.holder} /> : '없음'],
    ['FA 등급', t.grade ? `${t.grade}등급` : '해당 없음'], ['신인 드래프트 참가', r.picked ? <>지명 완료, <Team id={r.picked} /></> : r.draft ? '필요' : '필요 없음'],
  ];
  return <div className="homebox"><h3>국내 복귀 자격 <span className={`tag ${TONE[r.status]}`}>{r.status}</span></h3>
    <dl className="wk-kv">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl><p className="sub small">{TRIPS[t.k].rule}</p></div>;
}

/** 복귀 업무에서 할 수 있는 일 */
function Acts({ c }: { c: HomeCase }) {
  const g = useGame(), [ask, setAsk] = useState<Ask | null>(null), run = (id: string) => { act((s) => actHome(s, c.id, id)); };
  const pick = (a: HomeAct) => (a.confirm ? setAsk({ ...a.confirm, ...(a.danger ? { danger: true } : {}), run: () => run(a.id) }) : run(a.id)), list = homeActs(g, c), n = activeNeg(g, c.pid), st = homeStage(g, c);
  return <>{!!list.length && <div className="asks">{list.map((a) => <button key={a.id} type="button" className={a.primary ? 'on' : ''} disabled={!!a.block} onClick={() => pick(a)}><b>{a.label}</b><span className="sub small">{a.block ?? a.hint}</span></button>)}</div>}
    {(st === '원소속 협상' || st === '구단 협상') && n && <div className="row"><button type="button" className="btn pri" onClick={() => { closePlayer(); go('nego'); }}>협상 화면 열기</button><span className="sub small">계약은 협상 화면에서 승인해야 맺어집니다</span></div>}
    {st === '드래프트 대기' && <div className="row"><button type="button" className="btn" onClick={() => { closePlayer(); goTab('news', 'draft'); }}>드래프트 정보 보기</button></div>}
    <Confirm ask={ask} onClose={() => setAsk(null)} /></>;
}
/** 구단이 살펴보는 자료와 자격에 맞는 구단의 관심 */
function Market({ p }: { p: Player }) {
  const g = useGame(), list = homeClubs(g, p), parts = homeParts(g, p);
  return <div><h3>구단의 평가</h3><p className="sub small">OVR {p.ovr}, {g.year - p.birthYear}세. {parts.map((x) => `${x.name} ${x.v > 0 ? '+' : ''}${x.v} (${x.text})`).join(', ')}</p>
    <ul className="items">{list.slice(0, 5).map((x) => { const pay = compText(g, p, x.id); return <li key={x.id} className="row homeclub"><span className="grow"><Team id={x.id} /><span className="sub small"> 예상 역할 {x.role}, 연봉 여력 {x.room}{x.comp && `, ${x.comp}`}</span>{pay && <span className="sub small" style={{ display: 'block' }}>{pay}</span>}</span><span className={`tag ${x.want === '높음' ? 'good' : x.want === '낮음' ? 'bad' : ''}`}>관심 {x.want}</span></li>; })}</ul></div>;
}

/** 업무 센터의 복귀 업무 한 건 */
export function HomeDetail({ c }: { c: HomeCase }) {
  const g = useGame(), p = g.players[c.pid], st = homeStage(g, c), r = p && homeRule(g, p); if (!p) return null;
  return <article className="stack"><SceneBanner pic={homePic(g, c)}><span className="nmeta"><span className="tag">국내 복귀</span>{r && <span className="tag">{TRIPS[r.t.k].name}</span>}<Due g={g} to={c.end ? null : homeDue(g, c)} /></span><h3>{p.name} 국내 복귀</h3><p className="small">{st}</p></SceneBanner>
    <People p={p} team={p.overseas ?? r?.holder ?? p.teamId} />
    <Steps list={HOME_STEPS} at={homeStep(st)} end={!!c.end} />
    <div className="wbg"><p>{homeNote(g, c)}{!c.end && '.'}</p>{c.x && <p className="sub small">{c.own ? '선수의 생각' : '의뢰 배경'}: {c.x}</p>}</div>
    {!c.end && <Acts c={c} />}
    {!c.end && st !== '신규 의뢰' && <HomeInfo p={p} />}
    {c.clubs && !c.end && <Market p={p} />}
    <div><h3>진행 기록</h3><ol className="wlog">{c.log.map((l, i) => <li key={i}><span className="num sub">{fmtShort(l.d)}</span><span>{l.t}</span></li>)}</ol></div></article>;
}

/** 선수 화면 계약 관리 탭의 복귀 업무 */
export function HomeDesk({ p }: { p: Player }) {
  const g = useGame(), c = homeOf(g, p.id), r = homeRule(g, p), no = askHomeBlock(g, p);
  if (!r) return null;
  return <div><h3 style={{ marginBottom: 4 }}>국내 복귀 <span className={`tag ${TONE[r.status]}`}>{r.status}</span></h3>
    {c ? <div className="stack" style={{ gap: 8 }}><p><b>{homeStage(g, c)}</b> <span className="sub small">{homeNote(g, c)}</span></p><Acts c={c} /><div className="row"><button type="button" className="btn sm" onClick={() => openWork(c.id)}>업무 센터에서 보기</button></div></div>
      : <div className="row"><div className="grow"><b>복귀 의사 확인</b><div className="sub small">선수의 뜻을 듣고 국내 복귀를 준비합니다. {TRIPS[r.t.k].rule} 활동력 1</div></div><button type="button" className="btn sm" disabled={!!no} onClick={() => { const x = act((s) => askHome(s, p.id)); if (x?.ok && 'id' in x && x.id) openWork(x.id as string); }}>{no ?? '상의하기'}</button></div>}</div>;
}

/** 야구 뉴스 해외 탭: 해외에서 뛰거나 복귀를 준비하는 우리 선수 */
export function HomeList() {
  const g = useGame(), men = homeMen(g); if (!men.length) return null;
  return <Panel title="우리 해외파의 국내 복귀 자격" flush><div className="scroll"><table className="bids homelist"><thead><tr><th>선수</th><th>상태</th><th>진출 유형</th><th>원소속</th><th>보류권</th><th>해외 계약 만료</th><th>복귀 가능일</th><th>유예기간</th><th>FA 등급</th><th>드래프트</th><th /></tr></thead>
    <tbody>{men.map((p) => { const r = homeRule(g, p)!, c = homeOf(g, p.id), ban = r.t.k === 'direct' && !r.t.free && !r.picked; return <tr key={p.id}><td className="club"><PLink p={p} /> <span className="sub small">{p.pos} {p.ovr}{p.overseas ? `, ${teamName(p.overseas)}` : ''}</span></td>
      <td data-l="상태"><span className={`tag ${TONE[r.status]}`}>{r.status}</span></td><td data-l="진출 유형">{TRIPS[r.t.k].name}</td><td data-l="원소속">{r.t.from ? <Team id={r.t.from} /> : '없음'}</td><td data-l="보류권">{r.holder ? <Team id={r.holder} /> : '없음'}</td><td data-l="해외 계약 만료" className="num">{fmtDate(r.end)}</td><td data-l="복귀 가능일" className="num">{r.open <= g.date ? '지금' : fmtDate(r.open)}</td>
      <td data-l="유예기간">{!ban ? '없음' : r.status === '해외 계약 진행 중' ? '종료 후 2년' : r.left ? span(r.left) : '끝남'}</td><td data-l="FA 등급">{r.t.grade ?? '-'}</td><td data-l="드래프트">{r.draft ? '필요' : '필요 없음'}</td><td className="acts">{c && <button type="button" className="btn sm" onClick={() => openWork(c.id)}>{homeStage(g, c)}</button>}</td></tr>; })}</tbody></table></div></Panel>;
}
