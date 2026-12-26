/** FA 시장: 명단, 구단별 관심, 우리 선수의 전략, 역대 계약. 계약은 협상 화면에서 승인해야 맺어진다 */
import { useState, type ReactNode } from 'react';
import { BIG_FA } from '../engine/negotiation';
import { TEAMS, teamName } from '../engine/data/teams';
import { faClubs, faEntry, faLimit, faNow, faSoon, faState, faTaken, STRATS, stratBlock, strategy, type Strat } from '../engine/fa';
import { compText } from '../engine/homecoming';
import { recentText } from '../engine/recent';
import type { FaDeal, FaEntry, Player } from '../engine/types';
import { ageOf, clients, fmtShort, won } from '../engine/util';
import { faLeft } from '../engine/value';
import { PlayerTile, SortBar, useMobile } from './Mobile';
import { Empty, Modal, Panel, PLink, Tabs, Team, useSort } from './parts';
import { Portrait } from './Portrait';
import { MobileBg } from './MobileNav';
import { act, go, goTab, openPlayer, useGame } from './store';

type Filter = 'all' | 'mine' | 'done' | 'left';
const FILTERS: [Filter, string][] = [['all', '전체'], ['mine', '소속 고객'], ['done', '계약 완료'], ['left', '미계약']];
type Key = 'est' | 'ovr' | 'age' | 'deal' | 'grade';
const KEYS: [Key, string][] = [['est', '예상 규모'], ['ovr', 'OVR'], ['age', '나이'], ['deal', '계약 총액'], ['grade', '등급']];
const signed = (e: FaEntry) => e.st === '계약' || e.st === '해외';

/** 휴대폰에서 협상, FA 시장, 해외 진출을 오가는 탭 */
export const DealTabs = ({ at }: { at: 'nego' | 'fa' | 'abroad' }) => <Tabs label="계약 화면" value={at} onChange={(v) => (v === 'abroad' ? goTab('news', 'abroad') : go(v))} tabs={[['nego', '계약 협상'], ['fa', 'FA 시장'], ['abroad', '해외 진출']] as const} />;
const Grade = ({ e }: { e: FaEntry }) => <span className={`tag${e.grade === 'A' ? ' gold' : ''}`} title={e.again ? 'FA 재자격' : e.trip ? '해외에서 돌아온 FA' : '신규 FA'}>{e.grade ? `${e.grade}등급` : '등급 없음'}</span>;
const Clubs = ({ ids }: { ids: string[] }) => <span className="fa-clubs">{ids.map((t) => <Team key={t} id={t} />)}</span>;

/** 계약하지 못한 우리 선수에게 새 전략을 제안한다 */
export function Strategies({ p }: { p: Player }) {
  const g = useGame(), e = faEntry(g, p.id); if (!e || p.agencyId !== 'me' || p.status !== '무소속') return null;
  return <details className="opts" open={g.date.slice(5) < '11-01'}><summary>미계약 전략 바꾸기</summary><p className="sub small">활동력 1을 쓰고 일주일에 한 번 제안할 수 있습니다. 선수가 받아들여야 바뀌며, 계약은 따로 승인해야 맺어집니다.</p>
    <div className="pushes">{(Object.keys(STRATS) as Strat[]).map((k) => { const b = stratBlock(g, p, k); return <button key={k} type="button" className="push" disabled={!!b} onClick={() => act((s) => strategy(s, p.id, k))}><b>{STRATS[k].label}</b><span>{STRATS[k].hint}</span><span className="sub small">{b ?? '활동력 1'}</span></button>; })}
      <button type="button" className="push" onClick={() => openPlayer(p.id, 'deal')}><b>해외 진출과 진로 상담</b><span>미국·일본 구단에 알리거나 은퇴 뒤의 길을 함께 살핍니다</span><span className="sub small">선수 화면에서 진행</span></button></div></details>;
}

function Detail({ e, onClose }: { e: FaEntry; onClose: () => void }) {
  const g = useGame(), p = g.players[e.pid], open = p?.status === '무소속' && !signed(e), list = open ? faClubs(g, p) : [], mine = p?.agencyId === 'me', D = e.deal;
  return <Modal label={`${e.name} FA 정보`} onClose={onClose} sheet>
    <div className="dhead">{p && <Portrait p={p} size={64} />}<div className="grow"><h2>{e.name}</h2><p className="who1"><Team id={e.from} /><Grade e={e} />{e.tag && <span className="tag gold">{e.tag}</span>}</p></div><button className="btn" onClick={onClose}>닫기</button></div>
    <div className="dbody stack">
      <dl className="kv"><dt>직전 연봉</dt><dd className="num">{e.pay ? won(e.pay) : '-'}</dd><dt>예상 계약</dt><dd className="num">{e.years}년 {won(e.est)} 안팎</dd>{D && <><dt>체결 계약</dt><dd><b className="gold num">{D.y}년 {won(D.total)}</b><br /><span className="sub small">{teamName(D.t)}, 계약금 {won(D.bonus)}, 연봉 {won(D.salary)}{D.inc ? `, 인센티브 연 최대 ${won(D.inc)}` : ''}</span></dd></>}</dl>
      {open && compText(g, p, TEAMS.find((t) => t.id !== e.from)!.id) && <p className="warn">{compText(g, p, TEAMS.find((t) => t.id !== e.from)!.id)}</p>}
      {open && <section><h3>구단별 관심</h3><ul className="items fa-want">{list.map((c) => <li key={c.id}><Team id={c.id} /><span className={c.block ? 'sub' : c.v >= 65 ? 'good b' : c.v >= 46 ? '' : 'sub'}>{c.block ? '참여 안 함' : c.v >= 65 ? '적극적' : c.v >= 46 ? '관심' : '소극적'}</span><span className="sub small">{c.block ?? c.why.join(', ')}</span></li>)}</ul></section>}
      {open && mine && <Strategies p={p} />}
      {!!e.log.length && <section><h3>진행 기록</h3><ul className="items">{e.log.map((l, i) => <li key={i} className="row"><span className="sub small nw">{fmtShort(l.d)}</span><span className="grow">{l.t}</span></li>)}</ul></section>}
    </div>
    <div className="dfoot">{p && <button className="btn" onClick={() => { onClose(); openPlayer(p.id); }}>선수 정보</button>}{open && mine && <button className="btn pri" onClick={() => { onClose(); go('nego'); }}>협상 화면</button>}</div>
  </Modal>;
}

/** 휴대폰에서는 규정을 접어 둔다 */
const Rule = ({ mob, children }: { mob: boolean; children: ReactNode }) => (mob ? <details className="panel fold"><summary>FA 규정 보기</summary>{children}</details> : <Panel title="FA 규정">{children}</Panel>);
/** 역대 큰 계약 */
function Records({ list }: { list: FaDeal[] }) {
  const g = useGame();
  return <Panel title="역대 FA 계약" flush>{list.length ? <ol className="items fa-rec">{list.slice(0, 10).map((x, i) => { const p = g.players[x.pid]; return <li key={`${x.pid}${x.d}`} data-me={x.by === 'me'}><b className="num sub">{i + 1}</b><div>{p ? <PLink p={p} /> : <b>{x.name}</b>} <span className="sub small">{x.pos}, {x.d.slice(0, 4)}년</span><div className="small"><Team id={x.t} />{x.from === x.t && <span className="sub"> 잔류</span>}</div></div><div className="r"><b className={`num${x.total >= BIG_FA ? ' gold' : ''}`}>{won(x.total)}</b><div className="sub small">{x.years}년</div></div></li>; })}</ol> : <Empty>아직 기록이 없습니다.</Empty>}</Panel>;
}

export function Fa() {
  const g = useGame(), mob = useMobile(), f = faNow(g), [flt, setFlt] = useState<Filter>('all'), [pid, setPid] = useState<string | null>(null), { key, desc, Th, set } = useSort<Key>('est');
  const all = f?.list ?? [], man = (e: FaEntry) => g.players[e.pid] as Player | undefined, isMine = (e: FaEntry) => (e.deal ? e.by : man(e)?.agencyId) === 'me';
  const pass = (e: FaEntry) => (flt === 'mine' ? isMine(e) : flt === 'done' ? signed(e) : flt === 'left' ? e.st === '협상' || e.st === '미계약' : true);
  const val = (e: FaEntry): number => (key === 'est' ? e.est : key === 'ovr' ? man(e)?.ovr ?? 0 : key === 'age' ? (man(e) ? ageOf(g, man(e)!) : 0) : key === 'deal' ? e.deal?.total ?? 0 : { A: 3, B: 2, C: 1, '': 0 }[e.grade ?? '']);
  const list = all.filter(pass).sort((a, b) => Number(a.st === '포기') - Number(b.st === '포기') || (val(b) - val(a)) * (desc ? 1 : -1) || b.est - a.est);
  const agency = (e: FaEntry) => { const id = e.by ?? man(e)?.agencyId; return id === 'me' ? g.agency.name : g.rivals.find((r) => r.id === id)?.name ?? '직접 협상'; };
  const state = (e: FaEntry): ReactNode => { const t = faState(g, e); return e.deal ? <span className="good">{t === '해외' ? '해외 진출' : '계약 완료'}</span> : <span className={/제안|경쟁/.test(t) ? 'gold' : t === '협상 중' || t.startsWith('승인') ? '' : 'sub'}>{t}</span>; };
  const want = (e: FaEntry) => (e.deal ? <><b className="num">{e.deal.y}년 {won(e.deal.total)}</b><div><Team id={e.deal.t} /></div></> : e.eye?.length ? <Clubs ids={e.eye.slice(0, 3)} /> : <span className="sub">-</span>);
  const cur = pid ? all.find((e) => e.pid === pid) : undefined, limit = faLimit(g), soon = faSoon(g), n = (k: Filter) => all.filter((e) => (k === 'mine' ? isMine(e) : k === 'done' ? signed(e) : k === 'left' ? e.st === '협상' || e.st === '미계약' : true)).length;
  const ours = (g.faLog ?? []).filter((x) => x.by === 'me').sort((a, b) => (a.d < b.d ? 1 : -1));
  return <div className="page">{mob && <><MobileBg k="lounge" /><DealTabs at="fa" /></>}
    <div className="fa-page"><Panel title={f ? `${f.y + 1}년 FA 시장` : 'FA 시장'} flush>
      {f && <div className="body facts"><div><span className="sub small">자격 선수</span><b className="num">{all.length}명</b></div><div><span className="sub small">시장에 남은 선수</span><b className="num">{n('left')}명</b></div><div><span className="sub small">체결 총액</span><b className="num gold">{won(all.reduce((a, e) => a + (e.deal?.total ?? 0), 0))}</b></div><div><span className="sub small">구단별 외부 영입 한도</span><b className="num">{limit}명</b></div></div>}
      {all.length ? <>
        <Tabs label="명단 구분" value={flt} onChange={setFlt} tabs={FILTERS.map(([k, t]) => [k, `${t} ${n(k)}`] as const)} />
        {mob ? <><SortBar value={key} desc={desc} opts={KEYS} set={set} /><ul className="pcs">{list.map((e) => { const p = man(e); const foot = <div className="fa-m"><div className="row"><Team id={e.from} /><Grade e={e} />{e.tag && <span className="tag gold">{e.tag}</span>}<b className="small">{state(e)}</b></div>
          <dl className="cells"><div><dt>{e.deal ? '체결 계약' : '예상 계약'}</dt><dd>{e.deal ? `${e.deal.y}년 ${won(e.deal.total)}` : `${e.years}년 ${won(e.est)}`}</dd></div><div><dt>{e.deal ? '계약 구단' : '관심 구단'}</dt><dd>{e.deal ? <Team id={e.deal.t} /> : e.eye?.length ? <Clubs ids={e.eye.slice(0, 3)} /> : '없음'}</dd></div></dl>
          <div className="row"><span className="sub small grow">{agency(e)}</span><button type="button" className="btn sm" onClick={() => setPid(e.pid)}>{e.deal ? '자세히' : '구단 관심도'}</button>{isMine(e) && !signed(e) && p?.status === '무소속' && <button type="button" className="btn sm pri" onClick={() => go('nego')}>협상 현황</button>}</div></div>;
          return p ? <PlayerTile key={e.pid} p={p} sub={<>{ageOf(g, p)}세</>} line={recentText(g, p)}>{foot}</PlayerTile> : <li key={e.pid} className="pc"><b style={{ padding: 12 }}>{e.name} <span className="sub small">{e.pos}</span></b><div className="pc-foot">{foot}</div></li>; })}</ul></>
          : <div className="scroll"><table className="fa-tab"><thead><tr><th>선수</th><Th k="age" cls="r">나이</Th><Th k="ovr" cls="r">OVR</Th><th>직전 시즌</th><th>원소속</th><Th k="grade">등급</Th><Th k="est" cls="r">예상 계약</Th><Th k="deal">관심 구단·계약</Th><th>진행</th><th>에이전시</th><th /></tr></thead>
            <tbody>{list.map((e) => { const p = man(e); return <tr key={e.pid} className={isMine(e) ? 'me' : ''}><td><span className="who1">{p && <Portrait p={p} size={38} />}<span>{p ? <PLink p={p} /> : <b>{e.name}</b>} <span className="sub small">{e.pos}</span>{e.tag && <div><span className="tag gold">{e.tag}</span></div>}</span></span></td>
              <td className="r">{p ? ageOf(g, p) : '-'}</td><td className="r b">{p?.ovr ?? '-'}</td><td className="small">{p ? recentText(g, p) : '-'}</td><td><Team id={e.from} /></td><td><Grade e={e} /></td><td className="r nw num">{e.years}년<br />{won(e.est)}</td><td>{want(e)}</td><td className="nw">{state(e)}</td><td className="small">{agency(e)}</td><td><button className="btn sm" onClick={() => setPid(e.pid)}>자세히</button></td></tr>; })}</tbody></table></div>}
        {!list.length && <Empty>{flt === 'mine' ? '이번 시장에 나온 소속 선수가 없습니다.' : '해당하는 선수가 없습니다.'}</Empty>}
      </> : <Empty>11월 8일에 FA 자격 선수를 공시하고, 11월 10일 승인을 거쳐 11월 11일에 시장이 열립니다.</Empty>}
    </Panel>
    <div className="stack">
      {!!f?.list.some((e) => e.deal) && <Panel title="구단별 영입" flush><ul className="items fa-use">{TEAMS.map((t) => ({ t, out: faTaken(g, t.id), own: all.filter((e) => e.deal?.t === t.id && e.from === t.id) })).filter((x) => x.out.length || x.own.length).sort((a, b) => b.out.length - a.out.length).map(({ t, out, own }) => <li key={t.id}><Team id={t.id} /><span className="sub small grow">{[...out.map((e) => e.name), ...own.map((e) => `${e.name} 잔류`)].join(', ')}</span><span className={`num small${out.length >= limit ? ' bad' : ''}`}>외부 {out.length}/{limit}</span></li>)}</ul></Panel>}
      <Panel title="곧 자격을 얻는 소속 선수" flush>{soon.length ? <ul className="items">{soon.map((p) => <li key={p.id} className="row"><span className="grow"><PLink p={p} /> <span className="sub small">{p.pos}, {ageOf(g, p)}세</span></span><span className="small">{faLeft(p) ? `자격까지 ${faLeft(p)}시즌` : `${p.contract!.endYear}년 계약 종료 뒤`}</span></li>)}</ul> : <Empty>{clients(g).length ? '내년 안에 자격을 얻는 소속 선수가 없습니다.' : '소속 선수가 없습니다.'}</Empty>}</Panel>
      {!!ours.length && <Panel title="우리 회사의 FA 계약" flush><ul className="items">{ours.slice(0, 8).map((x) => <li key={`${x.pid}${x.d}`} className="row"><span className="grow">{g.players[x.pid] ? <PLink p={g.players[x.pid]} /> : <b>{x.name}</b>} <span className="sub small">{x.d.slice(0, 4)}년, {teamName(x.t)}</span></span><b className="num">{x.years}년 {won(x.total)}</b></li>)}</ul></Panel>}
      <Records list={g.faLog ?? []} />
      <Rule mob={mob}><dl className="kv fa-rule"><dt>자격</dt><dd>1군 등록 시즌을 채우면 취득, 계약 뒤 4시즌이 지나면 재취득</dd><dt>등급</dt><dd>최근 3년 평균 연봉이 구단 3위·전체 30위 안이면 A, 구단 10위·전체 60위 안이면 B, 나머지와 처음 자격을 얻은 만 35세 이상은 C. 두 번째 FA는 B, 세 번째부터 C</dd><dt>보상</dt><dd>A는 보호 20명 밖 1명과 연봉 200% 또는 300%, B는 보호 25명 밖 1명과 100% 또는 200%, C는 150%</dd><dt>한도</dt><dd>승인 인원에 따라 구단마다 외부 FA 1~4명</dd><dt>해외</dt><dd>미국은 1군 6시즌, 일본은 8시즌을 채워야 다른 구단과 협상 가능</dd></dl></Rule>
    </div></div>
    {cur && <Detail e={cur} onClose={() => setPid(null)} />}
  </div>;
}
