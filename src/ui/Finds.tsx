/** 숨은 유망주 발굴 보고서. 선수 발굴 화면의 한 탭으로 들어간다 */
import { useState } from 'react';
import type { Find, GameState, Player } from '../engine/types';
import { ageOf, clubOf, fmtDate, won } from '../engine/util';
import { teamName } from '../engine/data/teams';
import { latestLine, lineText } from '../engine/stats';
import { opinion, stageForm, stageText, strengths, watchers, youthStage } from '../engine/gems';
import { recruitBlock, recruitChance, signCost, wishes } from '../engine/recruiting';
import { Empty, Panel } from './parts';
import { Portrait } from './Portrait';
import { act, openPlayer, useGame } from './store';

const club = (p: Player) => youthStage(p)?.at ?? (p.status === '은퇴' ? '은퇴' : `${teamName(clubOf(p))}${p.status === '프로' ? ` ${p.squad}` : ''}`);
const level = (v: number) => (v >= 0.6 ? '높음' : v >= 0.3 ? '보통' : '낮음');
/** 능력치 변화: 학교와 프로에서 남긴 기록에 지금 값을 더한다 */
function growth(g: GameState, p: Player): [number, number][] {
  const m = new Map<number, number>();
  for (const y of p.youth ?? []) m.set(y.y, y.ovr);
  for (const c of p.career) if (c.ovr !== undefined) m.set(c.year, c.ovr);
  if (p.lastOvr !== undefined && !m.has(g.year - 1)) m.set(g.year - 1, p.lastOvr);
  if (p.status !== '은퇴') m.set(g.year, p.ovr);
  return [...m].sort((a, b) => a[0] - b[0]).slice(-5);
}

export function Finds() {
  const g = useGame(), [all, setAll] = useState(false);
  const list = g.finds.filter((f) => g.players[f.pid]), live = list.filter((f) => { const p = g.players[f.pid]; return p.agencyId !== 'me' && p.status !== '은퇴' && !recruitBlock(g, p); });
  const show = all ? list : live;
  return (
    <Panel title={`발굴 보고서 ${show.length}건`} extra={list.length > live.length ? <label className="row"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />영입이 끝난 선수도 보기</label> : undefined} flush>
      {show.length ? <ul className="fd">{show.map((f) => <Card key={f.pid} f={f} p={g.players[f.pid]} />)}</ul>
        : <Empty>{list.length ? '지금 영입을 제안할 수 있는 선수가 없습니다.' : '아직 보고서가 없습니다.'} 위에서 발굴을 시작하거나, 달마다 들어오는 스카우트 제보를 기다려 보세요.</Empty>}
    </Panel>
  );
}

function Card({ f, p }: { f: Find; p: Player }) {
  const g = useGame(), { good, bad } = strengths(p), rivals = watchers(g, p), block = recruitBlock(g, p), w = wishes(g, p);
  const odds = recruitChance(g, p, w.fee, w.years), l = latestLine(p), form = stageForm(p), years = growth(g, p);
  const last = p.career.at(-1), now = l.bat || l.pit ? lineText(l.bat, l.pit) : '';
  const line = stageText(p) || (now && now !== '1군 기록 없음' ? now : last?.minorBat || last?.minorPit ? `${last.year}년 2군 ${lineText(last.minorBat, last.minorPit)}` : '이번 시즌 출전 기록이 없습니다.');
  const mine = p.agencyId === 'me', owner = p.agencyId && !mine ? g.rivals.find((r) => r.id === p.agencyId)?.name ?? '다른 에이전시' : null;
  return (
    <li>
      <div className="fd-hd"><Portrait p={p} size={64} /><div className="grow"><div className="row"><button className="link fd-name" onClick={() => openPlayer(p.id)}>{p.name}</button><span className="tag">{p.pos}</span><span className="tag gold">{f.kind}</span></div>
        <div className="sub small">{club(p)}, {ageOf(g, p)}세</div><div className="sub small">{fmtDate(f.d)} {f.by === '의뢰' ? '발굴 의뢰' : '스카우트 제보'}</div></div>
        <div className="fd-ovr"><span className="sub small">OVR</span><b className="num">{p.ovr}</b>{p.ovr !== f.ovr && <span className={`small num ${p.ovr > f.ovr ? 'good' : 'bad'}`}>{p.ovr > f.ovr ? '+' : ''}{p.ovr - f.ovr}</span>}</div></div>
      <dl className="kv">
        <dt>최근 성적</dt><dd>{line}{form !== null && form >= 1 && <span className="good small"> 돋보임</span>}</dd>
        {years.length > 1 && <><dt>OVR 기록</dt><dd className="num">{years.map(([y, v]) => `${y}년 ${v}`).join(' → ')}</dd></>}
        <dt>장점</dt><dd>{good.join(', ')}</dd><dt>약점</dt><dd>{bad.join(', ')}</dd>
        <dt>다른 에이전시</dt><dd>{owner ? `${owner} 소속` : rivals.length ? <span className={rivals.length >= 3 ? 'bad' : ''}>{rivals[0].name}{rivals.length > 1 ? ` 외 ${rivals.length - 1}곳` : ''} 관심</span> : '관심 없음'}</dd>
      </dl>
      <p>{opinion(g, p)}</p>
      <div className="row fd-ft">{mine ? <span className="tag gold">우리 소속 선수</span> : block ? <span className="sub small">{p.status === '은퇴' ? '은퇴한 선수입니다.' : block}</span> : <span className="small">영입 가능성 <b>{level(odds)}</b> <span className="num sub">{Math.round(odds * 100)}%, 영입 비용 {won(signCost(p))}</span></span>}<span className="grow" />
        <button className="btn sm" onClick={() => act((s) => { s.finds = s.finds.filter((x) => x.pid !== f.pid); }, { silent: true })}>지우기</button>
        <button className={`btn sm ${mine || block ? '' : 'pri'}`} onClick={() => openPlayer(p.id, mine || block ? 'info' : 'deal')}>{mine || block ? '선수 정보' : '영입 협상'}</button></div>
    </li>
  );
}
