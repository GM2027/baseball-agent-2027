/** 소속팀이 없는 우리 선수의 재취업 계획. 선수 화면의 계약 관리 탭에 들어간다 */
import { useState } from 'react';
import type { Player } from '../engine/types';
import { LEAGUES } from '../engine/data/overseas';
import { teamShort } from '../engine/data/teams';
import { fmtShort, won } from '../engine/util';
import { latestLine, lineText } from '../engine/stats';
import { stageText } from '../engine/gems';
import { marketSalary } from '../engine/value';
import { activeNeg } from '../engine/negotiation';
import { needsOf } from '../engine/needs';
import { abroadBlock, CAREERS, clubJobs, endBlock, endCareer, indieBlock, leaguesFor, pitchAbroad, pitchClub, playIndie, requestTest, type CareerWay } from '../engine/rehire';
import { NeedList } from './Needs';
import { Indie, Team, type Ask } from './parts';
import { act, closePlayer, go, useGame } from './store';

export function Rehire({ p, ask }: { p: Player; ask: (a: Ask) => void }) {
  const g = useGame(), [all, setAll] = useState(false), list = clubJobs(g, p), n = activeNeg(g, p.id), l = latestLine(p), end = endBlock(g, p), indie = indieBlock(g, p), needs = needsOf(g, p);
  return (
    <section className="stack rehire"><h3>재취업 계획</h3>
      <dl className="kv" style={{ maxWidth: 480 }}>
        <dt>계약 상태</dt><dd>{p.faMarket ? 'FA, 소속팀 없음' : p.indie ? <>독립리그 <Indie name={p.indie} />, 프로 계약 없음</> : '소속팀 없음'}</dd>
        <dt>최근 성적</dt><dd>{stageText(p) || lineText(l.bat, l.pit)}</dd>
        <dt>건강</dt><dd>{p.injury ? <span className="bad">{p.injury.name}, {fmtShort(p.injury.until)} 복귀 예정</span> : '이상 없음'}</dd>
        <dt>희망 연봉</dt><dd className="num">{won(n?.want ?? Math.max(3000, Math.round(marketSalary(g, p) * 0.55 / 100) * 100))} 안팎</dd>
      </dl>
      {!!needs.length && <NeedList p={p} list={needs} />}
      {!!n?.offers.length && <div className="warn row"><span className="grow">구단 {n.offers.length}곳의 제안이 있습니다.</span><button type="button" className="btn pri sm" onClick={() => { closePlayer(); go('nego'); }}>협상 화면으로</button></div>}
      {p.job?.test && <p className="warn">{teamShort(p.job.test.t)} 입단 테스트 결과가 {fmtShort(p.job.test.d)}에 나옵니다.</p>}
      <div><b>국내 구단</b><p className="sub small">제안은 활동력 1, 입단 테스트는 활동력 2를 씁니다. 구단은 포지션 수요와 연봉 여력을 보고 답하고, 테스트는 능력치, 최근 성적, 그날의 컨디션으로 결정합니다. 육성선수 계약을 제안받을 수도 있습니다.</p>
        <ul className="items">{(all ? list : list.slice(0, 5)).map((x) => <li key={x.id} className="job"><div><Team id={x.id} /><div className="sub small">수요 <span className={x.want === '높음' ? 'good' : x.want === '낮음' ? 'bad' : ''}>{x.want}</span>, 예상 역할 {x.role}, 연봉 여력 {x.room}</div></div>
          <button type="button" className="btn sm" disabled={!!x.block} onClick={() => act((s) => pitchClub(s, p.id, x.id))}>{x.block ?? '선수 제안'}</button><button type="button" className="btn sm" disabled={!!x.test} onClick={() => act((s) => requestTest(s, p.id, x.id))}>{x.test && x.test !== x.block ? x.test : '입단 테스트'}</button></li>)}</ul>
        {!all && <button type="button" className="btn sm" onClick={() => setAll(true)}>10개 구단 모두 보기</button>}</div>
      <div className="row"><div className="grow"><b>독립리그</b><div className="sub small">4월부터 9월까지 경기에 나서며 성적을 쌓습니다. 언제든 프로 계약을 맺을 수 있습니다.</div></div><button type="button" className="btn sm" disabled={!!indie} onClick={() => act((s) => playIndie(s, p.id))}>{indie ?? '독립리그 합류'}</button></div>
      <div><b>해외 리그</b><p className="sub small">구단에 선수를 소개합니다. 활동력 2</p><div className="row">{leaguesFor(p).map((k) => { const b = abroadBlock(g, p, k); return <button key={k} type="button" className="btn sm" disabled={!!b} onClick={() => act((s) => pitchAbroad(s, p.id, k))}>{LEAGUES[k].country}{b ? ` (${b})` : ''}</button>; })}</div></div>
      <div><b>은퇴와 다른 진로</b><p className="sub small">{end ?? '선수가 새 출발을 받아들일 수 있습니다. 은퇴하면 되돌릴 수 없습니다.'}</p>{!end && <div className="row">{(Object.keys(CAREERS) as CareerWay[]).map((k) => <button key={k} type="button" className="btn sm" onClick={() => ask({ title: `${p.name} 선수의 은퇴를 확정할까요?`, body: `${CAREERS[k]}의 길을 갑니다. 에이전트 계약도 끝나며 되돌릴 수 없습니다.`, yes: '은퇴 확정', danger: true, run: () => { act((s) => endCareer(s, p.id, k)); } })}>{CAREERS[k]}</button>)}</div>}</div>
    </section>
  );
}
