/** LIVE EDITOR 화면. 저장을 눌러야 반영된다. */
import { useState } from 'react';
import type { Player } from '../engine/types';
import { CASH_MAX, editAgency, editPlayer, type PlayerEdit } from '../engine/editor';
import { maxAp } from '../engine/advance';
import { MIN_SALARY } from '../engine/data/config';
import { ratingKeys } from '../engine/value';
import { won } from '../engine/util';
import { Modal, Panel } from './parts';
import { act, useGame } from './store';

const Num = ({ label, value, min, max, step = 1, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) =>
  <label className="slide ed-row"><span>{label}</span><input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} /><b className="num r">{value}</b></label>;

export function PlayerEditor({ p, onClose }: { p: Player; onClose: () => void }) {
  const raw = p.ratings as unknown as Record<string, number>, mine = p.agencyId === 'me';
  const [r, setR] = useState(() => Object.fromEntries(ratingKeys(p).map(([k]) => [k, Math.round(raw[k])])));
  const [x, setX] = useState({ name: p.name, pot: p.pot, fame: p.fame, trust: Math.round(p.trust), salary: p.contract?.salary ?? 0, heal: false });
  const save = () => {
    // 손대지 않은 값은 보내지 않아 소수점 능력치가 반올림되지 않게 한다
    const ratings = Object.fromEntries(Object.entries(r).filter(([k, v]) => v !== Math.round(raw[k])));
    const e: PlayerEdit = { ...(x.name !== p.name ? { name: x.name } : {}), ...(Object.keys(ratings).length ? { ratings } : {}), ...(x.pot !== p.pot ? { pot: x.pot } : {}), ...(x.fame !== p.fame ? { fame: x.fame } : {}), ...(p.contract && x.salary !== p.contract.salary ? { salary: x.salary } : {}), ...(mine && x.trust !== Math.round(p.trust) ? { trust: x.trust } : {}), ...(x.heal ? { heal: true } : {}) };
    if (act((s) => editPlayer(s, p.id, e))?.ok) onClose();
  };
  return <Modal label={`${p.name} 편집`} narrow onClose={onClose}><div className="dhead"><h2 className="grow">{p.name} 편집</h2><span className="tag gold">LIVE EDITOR</span></div>
    <div className="dbody"><label className="field"><span>이름</span><input maxLength={30} value={x.name} onChange={(e) => setX({ ...x, name: e.target.value })} /></label>
      <div className="stack" style={{ gap: 8 }}>{ratingKeys(p).map(([k, label]) => <Num key={k} label={label} min={20} max={99} value={r[k]} onChange={(v) => setR({ ...r, [k]: v })} />)}
        <Num label="잠재력" min={20} max={99} value={x.pot} onChange={(pot) => setX({ ...x, pot })} /><Num label="인지도" min={0} max={100} value={x.fame} onChange={(fame) => setX({ ...x, fame })} />{mine && <Num label="신뢰도" min={0} max={100} value={x.trust} onChange={(trust) => setX({ ...x, trust })} />}</div>
      {p.contract && <label className="field"><span>연봉 (만원) {won(x.salary)}</span><input type="number" min={MIN_SALARY} max={1000000} step={500} value={x.salary} onChange={(e) => setX({ ...x, salary: Number(e.target.value) })} /></label>}
      {p.injury && <label className="row"><input type="checkbox" checked={x.heal} onChange={(e) => setX({ ...x, heal: e.target.checked })} />{p.injury.name} 부상 회복</label>}
      <p className="sub small">OVR은 능력치로 자동 계산되고, 잠재력은 OVR보다 낮아질 수 없습니다.</p></div>
    <div className="dfoot"><button className="btn" onClick={onClose}>취소</button><button className="btn pri" disabled={!x.name.trim()} onClick={save}>저장</button></div></Modal>;
}

export function AgencyEditor() {
  const g = useGame(), a = g.agency;
  const [x, setX] = useState({ cash: a.cash, reputation: a.reputation, ap: a.ap });
  return <Panel title="LIVE EDITOR" extra={<span className="tag good">보유 중</span>}><div className="stack" style={{ gap: 10 }}><label className="field"><span>자금 (만원) {won(x.cash)}</span><input type="number" min={0} max={CASH_MAX} step={1000} value={x.cash} onChange={(e) => setX({ ...x, cash: Number(e.target.value) })} /></label>
    <Num label="명성" min={0} max={100} step={0.1} value={x.reputation} onChange={(reputation) => setX({ ...x, reputation })} /><Num label="활동력" min={0} max={maxAp(g)} value={x.ap} onChange={(ap) => setX({ ...x, ap })} />
    <div className="row"><button className="btn pri" onClick={() => act((s) => editAgency(s, x))}>적용</button><span className="sub small grow">선수는 선수 정보 창의 편집 버튼으로 바꿉니다. 자금 변경은 장부에 남습니다.</span></div></div></Panel>;
}
