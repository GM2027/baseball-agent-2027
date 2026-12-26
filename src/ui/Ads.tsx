/** 광고 제안 검토, 협상, 체결 화면과 스폰서 목록. 최종 승인을 누르기 전에는 계약되지 않는다 */
import { useState, useSyncExternalStore } from 'react';
import type { AdCond, AdContract, InboxItem } from '../engine/types';
import { adBlock, adNext, adOdds, adPull, COND, payPlan } from '../engine/ads';
import { adFeeOf } from '../engine/agentTerms';
import { companyOf, needOf, SCALE, SPONSORS, type AdField, type Company } from '../engine/data/brands';
import { resolveInbox } from '../engine/advance';
import { feeOf } from '../engine/finance';
import { clients, fmtDate, fmtShort, josa, won } from '../engine/util';
import { originOf } from '../engine/skill';
import { SceneBanner } from './Art';
import { CompanyLogo } from './Brand';
import { JobMark } from './Job';
import { Empty, Modal, Panel, PLink } from './parts';
import { Portrait } from './Portrait';
import { act, useGame } from './store';

let at: string | null = null;
const subs = new Set<() => void>();
export const openAd = (id: string | null) => { at = id; subs.forEach((f) => f()); };
const useAd = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => at);
/** 광고 제안 창. 앱에 하나만 둔다 */
export function AdRoom() { const id = useAd(); return id ? <Room key={id} id={id} /> : null; }

export const Firm = ({ c }: { c: Company }) => <div className="firm"><span className="tag">{c.field}</span><span className={`tag ${c.scale >= 3 ? 'gold' : ''}`}>{SCALE[c.scale]}</span><span className="sub small">{c.detail}, 브랜드 인지도 <b className="num">{c.fame}</b></span></div>;

function Terms({ it }: { it: InboxItem }) {
  const g = useGame(), d = it.data!, p = g.players[it.playerId!], pct = adFeeOf(p.agent), fee = feeOf(it.amount!, pct);
  return <dl className="kv">
    <dt>활동</dt><dd>{d.kind}</dd><dt>기간</dt><dd>{d.months}개월</dd><dt>총액</dt><dd className="b">{won(it.amount!)}</dd>
    {Number(d.up) > 0 && <><dt>계약금</dt><dd>{won(Number(d.up))} <span className="sub small">총액에 포함</span></dd></>}
    <dt>지급</dt><dd>{payPlan(Number(d.pays))}</dd><dt>촬영</dt><dd>{d.shoots ?? 0}회</dd><dt>독점</dt><dd>{Number(d.only) ? '있음, 끝날 때까지 다른 광고 불가' : '없음'}</dd>
    <dt>중도 해지</dt><dd>{d.quit === 'back' ? '남은 금액의 10%를 선수가 부담' : '위약금 없음'}</dd>
    <dt>선수 몫</dt><dd>{won(it.amount! - fee)}</dd><dt>에이전시 수수료 {pct}%</dt><dd className="gold b">{won(fee)}</dd>
  </dl>;
}

function Room({ id }: { id: string }) {
  const g = useGame(), [step, setStep] = useState<'talk' | 'final'>('talk'), [signed, setSigned] = useState<AdContract | null>(null), [say, setSay] = useState('');
  const it = g.inbox.find((x) => x.id === id), close = () => openAd(null);
  if (signed) { const p = g.players[signed.playerId]; return <Modal label="광고 계약 체결" onClose={close} narrow><div className="dbody signed"><SceneBanner pic="event/brand_photoshoot" cls="wide" now />
    <div className="pair"><CompanyLogo name={signed.name} size={96} />{p && <Portrait p={p} size={96} />}</div>
    <h2>{signed.name}, {p?.name} 광고 계약 체결</h2>
    <dl className="kv"><dt>기간</dt><dd>{fmtDate(signed.start)} ~ {fmtDate(signed.end)}</dd><dt>총액</dt><dd className="b">{won(signed.total)}</dd><dt>오늘 입금된 수수료</dt><dd className="gold b">{won(signed.fee)}</dd>{!!signed.shoots?.length && <><dt>촬영</dt><dd>{signed.shoots.map(fmtShort).join(', ')}</dd></>}</dl>
  </div><div className="dfoot"><button className="btn pri" onClick={close}>확인</button></div></Modal>; }
  const name = String(it?.data?.brand ?? ''), c = companyOf(name), p = it?.playerId ? g.players[it.playerId] : undefined;
  if (!it || !it.data || !p) return <Modal label="광고 제안" onClose={close} narrow><div className="dbody"><p>{say || '이미 끝난 제안입니다.'}</p></div><div className="dfoot"><button className="btn pri" onClick={close}>닫기</button></div></Modal>;
  const run = (opt: string) => { const r = act((s) => resolveInbox(s, it.id, opt), { silent: true }); if (r) setSay(r.msg); return r; };
  const can = (o: string) => it.options.some((x) => x.id === o), odds = Math.round(adOdds(g, it) * 100), no = adBlock(g, it), pull = Math.round(adPull(g, p));
  const sign = () => { let made: AdContract | undefined; const r = act((s) => { const x = resolveInbox(s, it.id, 'accept'); if (x.ok) made = s.ads.at(-1); return x; }, { silent: true }); if (r?.ok && made) setSigned(structuredClone(made)); else { setSay(r?.msg ?? ''); setStep('talk'); } };
  return <Modal label={`${name} 광고 제안`} onClose={close} sheet>
    <div className="dhead ad-head"><CompanyLogo name={name} size={76} /><div className="grow"><h2>{name}</h2>{c && <Firm c={c} />}</div></div>
    <div className="dbody">
      {say && <p className="adsay" role="status">{say}</p>}
      {step === 'talk' ? <>
        <div className="row"><Portrait p={p} size={44} /><div className="grow"><PLink p={p} /><div className="sub small">선수 인기 {pull}{c && `, ${josa(name, '이/가')} 바라는 인기 ${needOf(c)}`}</div></div><span className="sub small nw">{it.expires && `${fmtShort(it.expires)}까지`}</span></div>
        <Terms it={it} /><p className="sub small">{COND[it.data.cond as AdCond]}</p>
        <div><h3>조건 협상</h3>{can('nego') || can('ease') || can('long') ? <><p className="sub small">한 번만 요구할 수 있습니다. 거절되면 제안이 그대로 남거나 드물게 철회됩니다. {c && (c.scale >= 3 ? '큰 기업은 올릴 수 있는 폭이 넓지만 기준이 까다롭습니다.' : '작은 기업은 요구를 잘 들어 주지만 예산이 적습니다.')}</p>
          <div className="pushes">{can('nego') && <button type="button" className="push" onClick={() => run('nego')}><b>금액 올리기</b><span>같은 활동에 더 높은 총액을 요구합니다</span><span className="gold small">수락 확률 {odds}%</span></button>}
            {can('ease') && <button type="button" className="push" onClick={() => run('ease')}><b>촬영·독점 줄이기</b><span>{Number(it.data.only) ? '독점을 빼면 총액이 15% 줄어듭니다' : '촬영을 한 번 줄입니다'}</span><span className="gold small">수락 확률 {odds}%</span></button>}
            {can('long') && <button type="button" className="push" onClick={() => run('long')}><span className="wtags">{originOf(g) === 'marketing' ? <JobMark k="marketing" /> : <span className="tag gold">마케팅 전문</span>}</span><b>장기 후원 제안</b><span>기간을 {Number(it.data.months) * 2}개월로 늘립니다. 총액은 60% 늘고 촬영이 한 번 더해집니다</span><span className="gold small">수락 확률 {odds}%</span></button>}</div></> : <p className="sub">조건 협상을 마쳤습니다.</p>}</div>
        {no && <p className="bad">{no}</p>}
      </> : <><h3>최종 확인</h3><Terms it={it} /><p>승인하면 바로 계약이 체결되고 첫 지급분의 수수료가 입금됩니다.</p></>}
    </div>
    <div className="dfoot">{step === 'talk' ? <><button className="btn" onClick={() => run('decline')}>거절</button><button className="btn" onClick={close}>나중에</button><button className="btn pri" disabled={!!no} onClick={() => { setSay(''); setStep('final'); }}>이 조건으로 진행</button></>
      : <><button className="btn" onClick={() => setStep('talk')}>이전</button><button className="btn pri" onClick={sign}>최종 승인, 계약 체결</button></>}</div>
  </Modal>;
}

/** 업무 메뉴의 스폰서 화면 */
export function Sponsors() {
  const g = useGame(), [f, setF] = useState<AdField | ''>(''), offers = g.inbox.filter((i) => i.type === 'sponsor' && i.data?.pays), live = g.ads.filter((a) => a.status === '진행');
  const mine = clients(g).filter((p) => p.status === '프로' || p.status === '해외').map((p) => adPull(g, p)), fields = [...new Set(SPONSORS.map((c) => c.field))];
  const list = SPONSORS.filter((c) => !f || c.field === f).sort((a, b) => Number(!!b.logo) - Number(!!a.logo) || b.scale - a.scale || b.fame - a.fame);
  return <div className="stack">
    <div className="two even"><Panel title="받은 광고 제안" extra={<span className="count">{offers.length}</span>} flush>{offers.length ? <ul className="items">{offers.map((i) => <li key={i.id} className="row"><CompanyLogo name={String(i.data!.brand)} size={44} /><div className="grow"><b>{String(i.data!.brand)}</b><div className="sub small">{g.players[i.playerId!]?.name}, {i.data!.months}개월, 총액 {won(i.amount!)}</div></div><button className="btn sm pri" onClick={() => openAd(i.id)}>제안 검토</button></li>)}</ul> : <Empty>지금 받은 제안이 없습니다. 선수의 인기가 오를수록 더 큰 기업이 찾아옵니다.</Empty>}</Panel>
      <Panel title="진행 중인 스폰서" extra={<span className="count">{live.length}</span>} flush>{live.length ? <ul className="items">{live.map((a) => { const p = g.players[a.playerId]; return <li key={a.id} className="row"><CompanyLogo name={a.name} size={44} /><div className="grow"><b>{a.name}</b><div className="sub small">{p && <PLink p={p} />} {a.kind}, {fmtDate(a.end)}까지</div><div className="small">총액 {won(a.total)}, 받은 수수료 {won(a.fee)}</div></div><span className="tag gold">{adNext(a)}</span></li>; })}</ul> : <Empty>진행 중인 광고 계약이 없습니다.</Empty>}</Panel></div>
    <Panel title="스폰서 기업" extra={<select aria-label="업종" style={{ width: 'auto' }} value={f} onChange={(e) => setF(e.target.value as AdField | '')}><option value="">모든 업종</option>{fields.map((x) => <option key={x}>{x}</option>)}</select>}>
      <ul className="firms">{list.map((c) => { const n = mine.filter((v) => v >= needOf(c)).length, now = live.filter((a) => a.name === c.name).length; return <li key={c.name}><CompanyLogo name={c.name} size={64} /><div><b>{c.name}</b><Firm c={c} /><p className="small">필요한 선수 인기 <b className="num">{needOf(c)}</b>, 조건에 맞는 소속 선수 {n}명{now > 0 && <span className="gold">, 계약 {now}건 진행 중</span>}</p></div></li>; })}</ul>
      <p className="sub small">선수 인기는 인지도에 최근 수상, 국가대표 경력, 회사 평판을 더한 값입니다. 조건을 채워도 제안이 보장되지는 않습니다.</p>
    </Panel>
  </div>;
}
