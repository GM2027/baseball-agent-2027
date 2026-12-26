/** 해외 지사: 개설, 확장, 철수. 사무실 화면의 한 탭 */
import { useState } from 'react';
import type { GameState } from '../engine/types';
import { BRANCHES, LOCAL_CUT, LOCAL_SCORE, OFFICES } from '../engine/data/config';
import { MAJORS } from '../engine/data/overseas';
import { branchBlock, branchLv, branchNeeds, branchReady, closeBlock, closeBranch, hasBranch, openBranch, seated, seatMax, type Seat } from '../engine/branch';
import { branchCost, expectedFeeOf } from '../engine/finance';
import { clients, won } from '../engine/util';
import { Confirm, Panel, type Ask } from './parts';
import { act, useGame } from './store';

/** 해외 정원을 나라별로 더한 값 */
export const awaySeats = (g: GameState) => ({ n: MAJORS.reduce((n, k) => n + (branchLv(g, k) ? seated(g, k).length : 0), 0), max: MAJORS.reduce((n, k) => n + seatMax(g, k), 0) });
export const seatText = (g: GameState, at: Seat = 'home') => `${seated(g, at).length} / ${seatMax(g, at)}명`;
/** 정원 표시: 지사가 있으면 국내와 해외를 나눠 적는다 */
export const seatLine = (g: GameState) => { const a = awaySeats(g); return hasBranch(g) ? `국내 ${seated(g, 'home').length}/${seatMax(g, 'home')}, 해외 ${a.n}/${a.max}` : `정원 ${OFFICES[g.agency.office].clients}명`; };
export const rosterTitle = (g: GameState) => (hasBranch(g) ? `소속 선수 ${clients(g).length}명` : `소속 선수 ${seatText(g)}`);

/** 해외 지사를 열기 위해 채워야 할 조건 */
export function BranchNeeds() {
  const g = useGame();
  return <ul className="items br-need">{branchNeeds(g).map((x) => <li key={x.name} className="row"><span className="grow">{x.name}</span><span className={x.ok ? 'good' : 'sub'}>{x.ok ? '충족' : x.now}</span></li>)}</ul>;
}

export function Branches() {
  const g = useGame(), [ask, setAsk] = useState<Ask | null>(null), ready = branchReady(g);
  return (
    <Panel title="해외 지사" flush>
      <p className="sub small br-note">지사를 연 나라의 현지 선수를 영입할 수 있습니다. 정원은 한국 선수와 따로 셉니다. 해외에서 뛰는 한국 선수는 본사가 맡습니다. 현지 선수의 수수료 가운데 {LOCAL_CUT}%는 현지 에이전트 몫이고, 회사 순위에는 현지 선수의 계약과 성적을 {LOCAL_SCORE}%만 반영합니다.</p>
      {!ready && <BranchNeeds />}
      <div className="brs">{MAJORS.map((k) => {
        const B = BRANCHES[k], lv = branchLv(g, k), next = B.lv[lv], block = branchBlock(g, k), stop = closeBlock(g, k), fee = seated(g, k).reduce((n, p) => n + expectedFeeOf(g, p), 0) * 10;
        return <section key={k} data-on={lv > 0}>
          <div className="row"><b className="grow">{B.land} 지사 <span className="sub small">{B.city}</span></b><span className={`tag ${lv ? 'gold' : ''}`}>{lv ? `${lv}단계 운영 중` : '미개설'}</span></div>
          <dl className="cells">
            {lv > 0 && <><div><dt>현지 선수</dt><dd>{seatText(g, k)}</dd></div><div><dt>월 운영비</dt><dd>{won(branchCost(g, k))}</dd></div><div><dt>연간 우리 몫</dt><dd>{won(fee)}</dd></div></>}
            {next && <><div><dt>{lv ? '확장 뒤 정원' : '정원'}</dt><dd>{next.clients}명</dd></div><div><dt>{lv ? '확장 비용' : '개설 비용'}</dt><dd>{won(next.price)}</dd></div><div><dt>{lv ? '확장 뒤 월 운영비' : '월 운영비'}</dt><dd>{won(branchCost(g, k, lv + 1))}</dd></div></>}
          </dl>
          {next && ready && block && <p className="sub small">{block}</p>}
          {lv > 0 && stop && !next && <p className="sub small">철수하려면: {stop}</p>}
          <div className="row">
            {next && <button className="btn pri" disabled={!!block} onClick={() => setAsk({ title: `${B.land} 지사를 ${lv ? '넓힐까요' : '열까요'}?`, body: `${lv ? '확장' : '개설'} 비용 ${won(next.price)}을 지금 지출하고, 매달 운영비로 ${won(branchCost(g, k, lv + 1))}이 나갑니다. 현지 선수를 ${next.clients}명까지 맡을 수 있습니다. 수수료의 ${LOCAL_CUT}%는 현지 에이전트가 가져가므로, 선수를 채우지 못하면 적자가 납니다.`, yes: lv ? '확장' : '개설', run: () => act((s) => openBranch(s, k)) })}>{lv ? '확장' : '개설'}</button>}
            {lv > 0 && <button className="btn" disabled={!!stop} title={stop ?? undefined} onClick={() => setAsk({ title: `${B.land} 지사에서 철수할까요?`, body: '개설과 확장에 쓴 비용은 돌려받지 못합니다. 맡고 있는 선수는 본사로 옮기며 본사 정원에 포함됩니다.', yes: '철수', run: () => act((s) => closeBranch(s, k)) })}>철수</button>}
          </div>
        </section>; })}</div>
      <Confirm ask={ask} onClose={() => setAsk(null)} />
    </Panel>
  );
}
