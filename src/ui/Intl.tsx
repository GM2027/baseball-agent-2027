/** 국제대회: 조 순위, 경기 결과, 대한민국 선수 성적, 역대 우승 */
import { useState } from 'react';
import type { Intl } from '../engine/types';
import { INTL, INTL_DAYS, intlLines, intlTable, KR, krResult, nationals, STAGE } from '../engine/intl';
import { fmtShort } from '../engine/util';
import { Nation } from './Flag';
import { Empty, Panel, PLink } from './parts';
import { Portrait } from './Portrait';
import { useGame } from './store';

export function IntlCup() {
  const g = useGame(), all = g.intl ?? [], [pick, setPick] = useState(0), t: Intl | undefined = all[Math.min(pick, all.length - 1)];
  const mine = (id?: string) => !!id && g.players[id]?.agencyId === 'me', called = g.date.slice(5) >= '11-01' && !all.some((x) => x.y === g.year) ? nationals(g) : [];
  const soon = `${g.date.slice(5) > INTL_DAYS[0] ? g.year + 1 : g.year}-${INTL_DAYS[0]}`;
  const Man = ({ x }: { x: { pid?: string; name?: string } }) => { const p = x.pid ? g.players[x.pid] : undefined; return p ? <PLink p={p} /> : <b>{x.name}</b>; };
  return <>
    <Panel title={t ? `${t.y} ${INTL}` : INTL} extra={all.length > 1 && <select aria-label="대회 선택" style={{ width: 'auto' }} value={Math.min(pick, all.length - 1)} onChange={(e) => setPick(Number(e.target.value))}>{all.map((x, i) => <option key={x.y} value={i}>{x.y}년</option>)}</select>}>
      {t?.win ? <p><b className="gold"><Nation n={t.win} /> 우승</b>, 준우승 <Nation n={t.lose!} />. 대한민국은 {krResult(t)}{krResult(t) === '조별리그' ? '에서 대회를 마쳤습니다' : '입니다'}.</p> : t?.next ? <p>대회가 진행 중입니다. 다음 경기는 {fmtShort(t.next)} {STAGE[t.day]}입니다.</p> : null}
      <p className="sub small">해마다 11월 12일부터 21일까지 여덟 나라가 겨룹니다. 11월 1일에 뽑힌 국가대표 28명이 실제 능력치로 경기하고, 조 2위까지 4강에 오릅니다.{(!t || t.win) && ` 다음 대회는 ${soon.slice(0, 4)}년 ${fmtShort(soon)}에 열립니다.`}</p></Panel>
    {!!called.length && <Panel title={`${g.year} 국가대표 ${called.length}명`}><div className="intl-men">{called.map((p) => <span key={p.id}><PLink p={p} /> <span className="sub small">{p.pos}</span>{mine(p.id) && <span className="tag">우리 선수</span>}</span>)}</div></Panel>}
    {t && <>
      {t.games.length >= 12 && <div className="futs">{([0, 1] as const).map((k) => <Panel key={k} title={`${k ? 'B' : 'A'}조`} flush><table><thead><tr><th className="r">순위</th><th>나라</th><th className="r">승</th><th className="r">패</th><th className="r">득점</th><th className="r">실점</th></tr></thead>
        <tbody>{intlTable(t, k).map((x, i) => <tr key={x.n} className={x.n === KR ? 'me' : ''}><td className="r">{i + 1}</td><td className={i < 2 ? 'b' : ''}><Nation n={x.n} /></td><td className="r">{x.w}</td><td className="r">{x.l}</td><td className="r">{x.rs}</td><td className="r">{x.ra}</td></tr>)}</tbody></table></Panel>)}</div>}
      <div className="two">
        <div className="stack">{[4, 3, 2, 1, 0].map((r) => { const l = t.games.filter((x) => x.r === r); return !!l.length && <Panel key={r} title={STAGE[r]} flush><ul className="items">{l.map((x) => <li key={x.a + x.b}><div className="hs-game"><span className={x.as > x.bs ? 'b' : 'sub'}><Nation n={x.a} /></span><b className="num">{x.as} : {x.bs}</b><span className={x.bs > x.as ? 'b' : 'sub'}><Nation n={x.b} /></span></div>{x.name && <div className="small hs-star"><Man x={x} /> <span className="sub">{x.t}</span></div>}</li>)}</ul></Panel>; })}</div>
        <div className="stack"><Panel title="대한민국 선수 성적" flush>{t.team.length || t.lines ? <ul className="items">{intlLines(g, t).map((x, i) => { const p = g.players[x.pid]; return <li key={x.pid} className="row">{p && i < 5 && <Portrait p={p} size={44} />}<div className="grow"><Man x={x} /> <span className="sub small">{x.pos}</span> {t.mvp === x.pid && <span className="tag gold">MVP</span>}{mine(x.pid) && <span className="tag">우리 선수</span>}<div className="small">{x.t}</div></div></li>; })}</ul> : <Empty>아직 치른 경기가 없습니다.</Empty>}</Panel>
          <Panel title="역대 대회" flush>{all.some((x) => x.win) ? <div className="scroll"><table><thead><tr><th>연도</th><th>우승</th><th>준우승</th><th>대한민국</th></tr></thead><tbody>{all.filter((x) => x.win).map((x) => <tr key={x.y}><td className="num sub">{x.y}</td><td className="b"><Nation n={x.win!} /></td><td><Nation n={x.lose!} /></td><td className={krResult(x) === '우승' ? 'gold b' : ''}>{krResult(x)}</td></tr>)}</tbody></table></div> : <Empty>첫 대회가 끝나면 우승 팀이 기록됩니다.</Empty>}</Panel></div>
      </div></>}
  </>;
}
