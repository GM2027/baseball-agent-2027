/** 구단 스카우트: 구단별 조직 현황과, 우리 선수를 살펴본 구단. 다른 선수에 대한 구단의 평가는 보여 주지 않는다 */
import { useMemo, useState } from 'react';
import { askReport, clubReport, eyesOn, scoutOrgs, SCOUTS, type ClubReport } from '../engine/clubScouts';
import { teamName } from '../engine/data/teams';
import type { Player } from '../engine/types';
import { fmtShort, addDays, won } from '../engine/util';
import { Empty, Modal, Panel, PLink, Team } from './parts';
import { Portrait } from './Portrait';
import { act, useGame } from './store';

function Paper({ p, t, r, onClose }: { p: Player; t: string; r: ClubReport; onClose: () => void }) {
  return <Modal label={`${p.name} 스카우트 보고서`} narrow onClose={onClose}>
    <div className="dhead"><Portrait p={p} size={56} /><div className="grow"><h2>{p.name} 스카우트 보고서</h2><p className="who1"><Team id={t} /><span className="sub small">{fmtShort(r.end)} 작성, {r.days / 7}주 조사</span></p></div><button className="btn" onClick={onClose}>닫기</button></div>
    <div className="dbody"><dl className="kv"><dt>조사 당시 OVR</dt><dd className="num">{r.ovr}</dd><dt>예상 POT</dt><dd><b className="gold num">{r.guess}</b> <span className="sub small">오차 ±{r.err} 안팎</span></dd><dt>성장 가능성</dt><dd>{r.grow}</dd><dt>장점</dt><dd>{r.good.join(', ')}</dd><dt>단점</dt><dd>{r.bad.join(', ')}</dd><dt>예상 시장 가치</dt><dd className="num">{won(r.value)}</dd></dl>
      <p className="sub small">{teamName(t)}의 평가이며 실제 성장과 다를 수 있습니다.</p></div>
  </Modal>;
}

export function ClubScouts() {
  const g = useGame(), orgs = useMemo(() => scoutOrgs(g), [g]), eyes = useMemo(() => eyesOn(g), [g]), [at, setAt] = useState<[string, string] | null>(null);
  const cur = at ? g.players[at[0]] : null, paper = cur && at ? clubReport(g, cur, at[1]) : null;
  return <><div className="two">
    <Panel title="우리 선수를 살펴본 구단" extra={<span className="sub small">보고서 요청은 활동력 1</span>} flush>{eyes.length ? <ul className="items">{eyes.map(({ p, t, f, block }) => <li key={p.id + t} className="job"><div><PLink p={p} /> <span className="sub small">{p.pos}</span><div className="small"><Team id={t} /> <span className="sub">{f.e === undefined ? `조사 중, ${fmtShort(addDays(f.d, f.n))} 무렵 완료` : `${fmtShort(f.end!)} 조사 완료`}</span></div></div>
      {f.see ? <button className="btn sm" onClick={() => setAt([p.id, t])}>보고서 보기</button> : <button className={`btn sm ${block ? '' : 'pri'}`} disabled={!!block} onClick={() => { const r = act((s) => askReport(s, p.id, t)); if (r?.ok) setAt([p.id, t]); }}>{block ?? '보고서 요청'}</button>}</li>)}</ul> : <Empty>아직 우리 선수를 조사한 구단이 없습니다.</Empty>}</Panel>
    <Panel title="구단별 스카우트 조직" flush><div className="scroll"><table><thead><tr><th>구단</th><th>능력</th><th className="r hm">인원</th><th className="r hm">조사 중</th><th className="r">보고서</th><th>찾는 포지션</th></tr></thead><tbody>{orgs.map((o) => <tr key={o.id}><td><Team id={o.id} /></td><td className={`nw ${o.skill === '최상위' ? 'gold b' : o.skill === '보강 필요' ? 'sub' : ''}`}>{o.skill}</td><td className="r nw hm">{o.men}명</td><td className="r nw hm">{o.now}건</td><td className="r nw">{o.done}건</td><td className="nw">{o.needs.slice(0, 2).map((k, i) => <span key={k} className={`tag ${i ? '' : 'gold'}`} style={{ marginRight: 4 }}>{k}</span>)}</td></tr>)}</tbody></table></div>
      <p className="body sub small">구단은 봄부터 드래프트 전까지 신인을, 가을과 겨울에는 무소속 선수와 해외파를 조사해 지명과 영입에 씁니다. 후보 명단과 보고서는 구단 내부 자료라 볼 수 없고, 우리와 계약한 선수의 보고서만 관계가 {SCOUTS.rel} 이상인 구단에 요청할 수 있습니다.</p></Panel>
  </div>{cur && at && paper && <Paper p={cur} t={at[1]} r={paper} onClose={() => setAt(null)} />}</>;
}
