/** 에이전트 계약 조항 고르기와 보기, 육성선수의 정식 전환과 방출 요청 */
import type { AgentExtra, Player, VowKey } from '../engine/types';
import { FEE_MIN } from '../engine/data/config';
import { AD_STD } from '../engine/data/config';
import { AD_FEES, BONUS_MAX, EXITS, presets, termLines, VOWS, vowText, vowsFor, VOW_MAX, type Exit } from '../engine/agentTerms';
import { askConvert, askRelease, convertBlock, convertChecks, convertOdds, isTrainee, releaseBlock, releaseOdds } from '../engine/trainee';
import { teamName } from '../engine/data/teams';
import { josa } from '../engine/util';
import type { Ask } from './parts';
import { act, useGame } from './store';

const same = (a: AgentExtra, b: AgentExtra, fee: number) => (a.bonusFee ?? fee) === (b.bonusFee ?? fee) && (a.adFee ?? AD_STD) === (b.adFee ?? AD_STD) && (a.exit ?? 'mutual') === (b.exit ?? 'mutual') && [...(a.vows ?? [])].sort().join() === [...(b.vows ?? [])].sort().join();

export function ExtraPicker({ p, fee, x, set }: { p: Player; fee: number; x: AgentExtra; set: (x: AgentExtra) => void }) {
  const vows = x.vows ?? [], list = presets(p, fee), at = list.find((y) => same(y.x, x, fee))?.id;
  const flip = (k: VowKey) => set({ ...x, vows: vows.includes(k) ? vows.filter((v) => v !== k) : [...vows, k] });
  return (
    <div className="stack terms">
      <div className="row" role="group" aria-label="계약 조항 묶음">{list.map((y) => <button key={y.id} type="button" className={`btn sm ${at === y.id ? 'pri' : ''}`} aria-pressed={at === y.id} title={y.hint} onClick={() => set(y.x)}>{y.label}</button>)}<span className="sub small">{list.find((y) => y.id === at)?.hint ?? '조항을 직접 골랐습니다'}</span></div>
      <details><summary>세부 조항</summary>
        <div className="filters">
          <label className="field"><span>계약금 수수료</span><select value={x.bonusFee ?? 'same'} onChange={(e) => set({ ...x, bonusFee: e.target.value === 'same' ? undefined : Number(e.target.value) })}><option value="same">연봉과 같게 ({fee}%)</option>{Array.from({ length: (BONUS_MAX - FEE_MIN) * 2 + 1 }, (_, i) => FEE_MIN + i / 2).map((f) => <option key={f} value={f}>{f}%</option>)}</select></label>
          <label className="field"><span>광고 수수료</span><select value={x.adFee ?? AD_STD} onChange={(e) => set({ ...x, adFee: Number(e.target.value) })}>{AD_FEES.map((f) => <option key={f} value={f}>{f}%</option>)}</select></label>
          <label className="field"><span>해지 위약금</span><select value={x.exit ?? 'mutual'} onChange={(e) => set({ ...x, exit: e.target.value as Exit })}>{(Object.keys(EXITS) as Exit[]).map((k) => <option key={k} value={k}>{EXITS[k].label}</option>)}</select></label>
        </div>
        <p className="sub small">{EXITS[x.exit ?? 'mutual'].hint}.</p>
        <fieldset className="vows"><legend>계약에 넣을 약속 ({VOW_MAX}가지까지)</legend>{vowsFor(p).map((k) => <label key={k} className="row"><input type="checkbox" checked={vows.includes(k)} disabled={!vows.includes(k) && vows.length >= VOW_MAX} onChange={() => flip(k)} /><span>{VOWS[k].label} <span className="sub small">{VOWS[k].hint}</span></span></label>)}</fieldset>
        <p className="sub small">약속을 지키면 신뢰가 6 오르고, 어기면 10 떨어집니다.</p>
      </details>
    </div>
  );
}

export function TermSheet({ p }: { p: Player }) {
  const g = useGame();
  return <div><h3>계약 내용</h3><dl className="kv">{termLines(g, p).map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}{p.agent!.vows?.map((v) => <div key={v.k} style={{ display: 'contents' }}><dt>약속</dt><dd>{vowText(p, v)}</dd></div>)}</dl></div>;
}

/** 육성선수의 전환 진행 상황과 방출 요청 */
export function ClubDesk({ p, ask }: { p: Player; ask: (a: Ask) => void }) {
  const g = useGame(), up = isTrainee(p), stop = up ? convertBlock(g, p) : null, cut = releaseBlock(g, p);
  if (p.status !== '프로' || !p.contract || (!up && p.squad !== '2군')) return null;
  const odds = releaseOdds(g, p);
  return (
    <div className="stack">
      {up && <><h3>육성선수</h3><p className="sub small">정식 선수로 전환해야 1군 경기에 나설 수 있습니다.</p>
        <ul className="items checks">{convertChecks(g, p).map((c) => <li key={c.name} className="row"><span className={c.ok ? 'good b' : 'sub b'}>{c.ok ? '충족' : '부족'}</span><span className="grow">{c.name}<span className="sub small"> {c.text}</span></span></li>)}</ul>
        <div className="row"><div className="grow"><b>정식 전환 요청</b><div className="sub small">활동력 2, 한 달에 한 번. 구단이 동의하면 새 연봉을 확인하고 승인합니다.</div></div><button className="btn sm pri" disabled={!!stop} onClick={() => act((s) => askConvert(s, p.id))}>{stop ?? `요청 · 동의 ${Math.round(convertOdds(g, p) * 100)}%`}</button></div></>}
      <div className="row"><div className="grow"><b>방출 요청</b><div className="sub small">활동력 1. 구단이 받아들이면 무소속이 되어 새 팀을 찾습니다.</div></div>
        <button className="btn sm danger" disabled={!!cut} onClick={() => ask({ title: `${josa(teamName(p.teamId), '과/와')} ${p.name}의 계약을 끝내 달라고 할까요?`, body: `되돌릴 수 없습니다. 받아들여지면 ${p.contract!.endYear}년까지의 연봉과 수수료가 사라지고, 새 팀을 구할 때까지 수입이 없습니다.`, yes: '방출 요청', danger: true, run: () => act((s) => askRelease(s, p.id)) })}>{cut ?? `요청 · 동의 ${Math.round(odds * 100)}%`}</button></div>
    </div>
  );
}
