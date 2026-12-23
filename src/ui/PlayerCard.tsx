import { useState } from 'react';
import type { BatLine, PitLine, Player } from '../engine/types';
import { FEE_MAX, FEE_MIN, REPORT_COST } from '../engine/data/config';
import { teamName, teamShort } from '../engine/data/teams';
import { ageOf, clubOf, diffDays, fmtDate, fmtShort, isPitcher, josa, won } from '../engine/util';
import { faLeft, marketValue, ratingKeys, visible } from '../engine/value';
import { avg, careerTotal, era, ip, ops, rate3, whip } from '../engine/stats';
import { propose, recruitBlock, recruitChance, scoutReport, signCost, terminate, wishes } from '../engine/recruiting';
import { meet, meetBlock } from '../engine/management';
import { activeNeg, availableKind, openNegotiation } from '../engine/negotiation';
import { outlook, postingBlock, postingChance, POSTING_DAYS, requestPosting } from '../engine/overseas';
import { TEAM } from '../engine/data/teams';
import { Confirm, Logo, Modal, Tabs, Team, type Ask } from './parts';
import { features } from '../engine/features';
import { PlayerEditor } from './Editor';
import { Portrait, Wardrobe } from './Portrait';
import { act, closePlayer, go, openShop, shrinkPhoto, toast, useGame, type CardTab } from './store';

export function agencyLabel(g: ReturnType<typeof useGame>, p: Player) {
  return p.agencyId === 'me' ? g.agency.name : p.agencyId === 'overseas' ? '해외 에이전시' : g.rivals.find((r) => r.id === p.agencyId)?.name ?? '없음';
}

export function PlayerCard({ id, first }: { id: string; first: CardTab }) {
  const g = useGame();
  const p = g.players[id];
  const mine = p?.agencyId === 'me';
  const [tab, setTab] = useState<CardTab>(first);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [edit, setEdit] = useState(false);
  if (!p) return null;
  const v = visible(p, g.year);
  return (
    <Modal label={`${p.name} 선수 정보`} onClose={closePlayer}>
      <div className="dhead pc-head">
        <Portrait p={p} size={64} />
        <div className="grow">
          <div className="row"><h2 style={{ fontSize: 19 }}>{p.name}</h2><span className="tag">{p.pos}</span>
            {mine && <span className="tag gold">소속 선수</span>}{p.injury && <span className="tag bad">{p.injury.name}</span>}{p.status !== '프로' && <span className="tag">{p.faMarket ? 'FA' : p.status}</span>}</div>
          <div className="sub small">{p.school ? `${p.school.name} ${p.school.level === '고교' ? p.school.grade + '학년' : `${p.school.grade}학년(대학)`}` : teamName(clubOf(p))}{p.status === '프로' ? ` ${p.squad}` : ''} · {ageOf(g, p)}세 · {p.nationality} · {p.hand}</div>
        </div>
        {p.teamId && TEAM[p.teamId] && <Logo id={p.teamId} size={48} />}{features.editor && p.status !== '은퇴' && <button className="btn sm" onClick={() => setEdit(true)}>편집</button>}<button className="btn sm" onClick={closePlayer}>닫기</button>
      </div>
      <Tabs label="선수 정보" value={tab} onChange={setTab} tabs={[['info', '프로필'], ['record', '커리어 기록'], ['deal', mine ? '계약 관리' : '영입']]} />
      <div className="dbody">
        {tab === 'info' && (
          <div className="half">
            <div className="stack">
              <Wardrobe key={p.id} p={p} />
              <div className="row" style={{ gap: 26 }}>
                <div><div className="sub small">능력치 OVR</div><b className="num" style={{ fontSize: 22 }}>{v.ovr}</b></div>
                <div><div className="sub small">잠재력 POT</div><b className="num gold" style={{ fontSize: 22 }}>{v.pot}</b></div>
              </div>
              {v.exact || p.scout >= 40 ? ratingKeys(p).map(([k, label]) => {
                const raw = Math.round((p.ratings as unknown as Record<string, number>)[k]);
                return <div key={k} className="rate"><span className="sub">{label}</span><span className="bar"><i style={{ width: `${raw}%` }} /></span><span className="num r">{raw}</span></div>;
              }) : <p className="sub">세부 능력치는 스카우팅 리포트를 작성하면 볼 수 있습니다.</p>}
              {!mine && p.scout < 100 && p.status !== '은퇴' && (
                <div className="row"><span className="sub small">스카우팅 정확도 {p.scout}%</span><button className="btn sm" disabled={g.agency.ap < 1 || g.agency.cash < REPORT_COST} onClick={() => act((s) => scoutReport(s, id))}>리포트 작성 · {won(REPORT_COST)}, 활동력 1</button></div>
              )}
            </div>
            <dl className="kv" style={{ alignContent: 'start' }}>
              <dt>시장 가치</dt><dd className="num b">{won(marketValue(g, p))}</dd>
              <dt>인지도</dt><dd className="num">{p.fame}</dd>
              <dt>계약</dt><dd>{p.contract ? <>{p.contract.type} {won(p.contract.salary)}<br /><span className="sub small">{p.contract.startYear}~{p.contract.endYear}년{p.contract.endYear < g.year ? ' (만료, 재계약 필요)' : ''}</span></> : '없음'}</dd>
              {p.nextContract && <><dt>다음 계약</dt><dd>{won(p.nextContract.salary)} <span className="sub small">{p.nextContract.startYear}~{p.nextContract.endYear}년</span></dd></>}
              {p.status === '프로' && p.nationality === '대한민국' && <><dt>FA 자격</dt><dd>{faLeft(p) ? `1군 ${faLeft(p)}시즌 남음` : '취득'}</dd></>}
              {p.homeTeam && <><dt>국내 원소속</dt><dd>{teamName(p.homeTeam)}</dd></>}
              <dt>1군 경력</dt><dd>{p.service}시즌</dd>
              <dt>성격 · 성장</dt><dd>{v.exact || p.scout >= 40 ? `${p.personality} · ${p.growth}` : '미확인'}</dd>
              <dt>커리어 목표</dt><dd>{mine || p.scout >= 40 ? p.goal : '미확인'}</dd>
              <dt>희망 구단</dt><dd>{p.favKnown ? p.favTeams.map(teamShort).join(', ') : mine ? '면담으로 확인' : '미확인'}</dd>
              {p.draft && <><dt>드래프트</dt><dd>{p.draft.year}년 {p.draft.round}라운드 {p.draft.pick}순위<br /><span className="sub small">{teamName(p.draft.teamId)}</span></dd></>}
              <dt>에이전시</dt><dd>{agencyLabel(g, p)}</dd>
              {p.injury && <><dt>부상</dt><dd className="bad">{fmtShort(p.injury.until)} 복귀 예정</dd></>}
            </dl>
          </div>
        )}
        {tab === 'record' && <Records p={p} />}
        {tab === 'deal' && (mine ? <Manage p={p} ask={setAsk} /> : <Recruit p={p} />)}
      </div>
      <Confirm ask={ask} onClose={() => setAsk(null)} />
      {edit && <PlayerEditor p={p} onClose={() => setEdit(false)} />}
    </Modal>
  );
}

const pitCells = (l: PitLine) => [l.g, l.w, l.l, l.sv, l.hld, ip(l.outs), l.so, l.bb, era(l).toFixed(2), whip(l).toFixed(2)];
const batCells = (l: BatLine) => [l.g, l.pa, l.h, l.hr, l.rbi, l.r, l.sb, l.bb, l.so, rate3(avg(l)), rate3(ops(l))];
function Records({ p }: { p: Player }) {
  const pit = isPitcher(p);
  const cols = pit ? ['경기', '승', '패', '세', '홀드', '이닝', '삼진', '볼넷', 'ERA', 'WHIP'] : ['경기', '타석', '안타', '홈런', '타점', '득점', '도루', '볼넷', '삼진', '타율', 'OPS'];
  const total = careerTotal(p);
  const rows: { key: string; label: string; team: string | null; line?: BatLine | PitLine; sub?: boolean }[] = [];
  const add = (key: string, label: string, team: string | null, line?: BatLine | PitLine, sub?: boolean) => { if (line) rows.push({ key, label, team, line, sub }); };
  add('c', '올해', p.teamId, pit ? p.pit : p.bat);
  add('cm', '올해 2군', p.teamId, pit ? p.minorPit : p.minorBat, true);
  add('ps', '올해 포스트시즌', p.teamId, pit ? p.psPit : p.psBat, true);
  add('os', '올해 해외', p.overseas ?? null, pit ? p.osPit : p.osBat, true);
  [...p.career].reverse().forEach((c) => {
    add(`${c.year}o`, `${c.year} 해외`, c.overseas ?? null, pit ? c.osPit : c.osBat, true);
    add(`${c.year}`, `${c.year}`, c.teamId, pit ? c.pit : c.bat);
    add(`${c.year}m`, `${c.year} 2군`, c.teamId, pit ? c.minorPit : c.minorBat, true);
  });
  const t = pit ? total.pit : total.bat;
  const cells = (l: BatLine | PitLine) => (pit ? pitCells(l as PitLine) : batCells(l as BatLine));
  return (
    <>
      {rows.length ? (
        <div className="scroll"><table>
          <thead><tr><th>시즌</th><th>소속</th>{cols.map((c) => <th key={c} className="r">{c}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => <tr key={r.key} className={r.sub ? 'sub' : ''}><td className="nw">{r.label}</td><td><Team id={r.team} /></td>{cells(r.line!).map((c, i) => <td key={i} className="r">{c}</td>)}</tr>)}
            {t && <tr className="b"><td className="nw gold">1군 통산</td><td />{cells(t).map((c, i) => <td key={i} className="r">{c}</td>)}</tr>}
          </tbody>
        </table></div>
      ) : <p className="sub">아직 프로 기록이 없습니다.</p>}
      <div className="half">
        <div><h3>수상</h3><p className={p.awards.length ? '' : 'sub'}>{p.awards.length ? p.awards.join(', ') : '수상 경력 없음'}</p></div>
        <div><h3>부상 이력</h3>{p.injuries.length ? p.injuries.map((x, i) => <div key={i} className="small">{fmtDate(x.from)} {x.name}, {x.days}일</div>) : <p className="sub">없음</p>}</div>
      </div>
      {!!p.recent?.length && <div><h3>최근 경기</h3>{p.recent.map((r, i) => { const [d, o, t2] = r.split('|'); return <div key={i} className="small"><span className="sub num">{fmtShort(d)} {teamShort(o)}전</span> {t2}</div>; })}</div>}
    </>
  );
}

function Terms({ p, renew }: { p: Player; renew?: boolean }) {
  const g = useGame();
  const w = wishes(g, p);
  const [fee, setFee] = useState(p.promised?.fee ?? w.fee);
  const [years, setYears] = useState(p.promised?.years ?? w.years);
  const stop = recruitBlock(g, p);
  const cost = signCost(p);
  const sure = p.promised && fee <= p.promised.fee && years === p.promised.years && diffDays(p.promised.date, g.date) <= 7;
  const prob = sure ? 1 : recruitChance(g, p, fee, years);
  const rival = p.rivalBid && g.rivals.find((r) => r.id === p.rivalBid!.agencyId);
  return (
    <div className="stack">
      <dl className="kv" style={{ maxWidth: 380 }}>
        <dt>선수의 요구</dt><dd>수수료 {w.fee}% 이하, {w.years}년</dd>
        <dt>중요하게 보는 것</dt><dd>{p.priority}</dd>
        {!renew && <><dt>현 에이전시</dt><dd>{agencyLabel(g, p)}{p.agent ? <span className="sub small"> ({fmtDate(p.agent.end)}까지)</span> : ''}</dd></>}
      </dl>
      {rival && <p className="warn">{josa(rival.name, '이/가')} 수수료 {p.rivalBid!.fee}%를 제시했습니다. 오늘 안에 다시 제안하지 않으면 선수를 놓칩니다.</p>}
      {p.promised && !stop && <p className="warn">선수가 수수료 {p.promised.fee}%, {p.promised.years}년이면 계약하겠다고 했습니다.</p>}
      {stop ? <p className="sub">{stop}</p> : (
        <div className="row" style={{ alignItems: 'end' }}>
          <label className="field"><span>수수료</span><select value={fee} onChange={(e) => setFee(Number(e.target.value))}>{Array.from({ length: (FEE_MAX - FEE_MIN) * 2 + 1 }, (_, i) => FEE_MIN + i / 2).map((f) => <option key={f} value={f}>{f}%</option>)}</select></label>
          <label className="field"><span>기간</span><select value={years} onChange={(e) => setYears(Number(e.target.value))}>{[1, 2, 3].map((y) => <option key={y} value={y}>{y}년</option>)}</select></label>
          <button className="btn pri" disabled={(g.agency.ap < 1 && !rival && !sure) || g.agency.cash < cost} onClick={() => act((s) => propose(s, p.id, fee, years))}>
            {renew ? '재계약 제안' : '계약 제안'} · 성공률 {Math.round(prob * 100)}%
          </button>
        </div>
      )}
      {!stop && <p className="sub small">활동력 1 사용{cost ? `, 성사되면 영입 비용 ${won(cost)} 지출` : ''}. 현재 활동력 {g.agency.ap}, 자금 {won(g.agency.cash)}.</p>}
    </div>
  );
}
const Recruit = ({ p }: { p: Player }) => (p.status === '은퇴' ? <p className="sub">은퇴한 선수입니다.</p> : <Terms p={p} />);

function Manage({ p, ask }: { p: Player; ask: (a: Ask) => void }) {
  const g = useGame();
  const kind = availableKind(g, p);
  const neg = activeNeg(g, p.id);
  const post = p.status === '프로' && p.nationality === '대한민국' && p.contract ? postingBlock(g, p) : undefined;
  const wait = meetBlock(g, p);
  return (
    <>
      <div className="row" style={{ gap: 24 }}>
        <div className="grow" style={{ minWidth: 200 }}><div className="row"><span className="sub">신뢰도</span><b className="num">{Math.round(p.trust)}</b></div><div className="bar"><i style={{ width: `${p.trust}%`, background: p.trust >= 65 ? 'var(--good)' : p.trust < 35 ? 'var(--bad)' : 'var(--gold)' }} /></div></div>
        <div><span className="sub small">에이전트 계약</span><br />수수료 {p.agent!.fee}% · {fmtDate(p.agent!.end)}까지</div>
      </div>
      {(neg || kind) && <div className="warn row"><span className="grow">{neg ? `${neg.kind} 협상이 진행 중입니다.` : `지금 ${kind!.kind} 협상을 시작할 수 있습니다.`}</span>
        <button className="btn pri sm" onClick={() => { const r = neg ?? act((s) => openNegotiation(s, p.id)); if (r && typeof r !== 'string') go('nego'); }}>{neg ? '협상 화면으로' : '제안 받기'}</button></div>}
      <div className="row"><div className="grow"><b>면담</b><div className="sub small">신뢰도가 오르고, 첫 면담에서 희망 구단을 알 수 있습니다. 활동력 1</div></div><button className="btn sm" disabled={!!wait} onClick={() => act((s) => meet(s, p.id))}>{wait ?? '면담하기'}</button></div>
      <p className="sub small">훈련과 출전은 구단이, 일상적인 선수 관리와 광고 영업은 에이전시가 자동으로 처리합니다. 광고 제안이 오면 에이전시 화면에서 승인하세요.</p>
      {post !== undefined && !features.global && <div className="row"><div className="grow"><b>해외 진출</b><div className="sub small">미국·일본 구단과의 계약은 GLOBAL BASEBALL에서 열립니다.</div></div><button className="btn sm" onClick={() => openShop()}>DLC 보기</button></div>}
      {post !== undefined && features.global && neg?.kind !== '해외' && <div><h3 style={{ marginBottom: 4 }}>해외 진출</h3>
        <p className="sub small">{outlook(g, p).map((o) => `${o.name} 관심 ${o.label}`).join(' · ')}</p>
        <div className="row" style={{ marginTop: 6 }}><div className="grow"><b>포스팅 신청</b><div className="sub small">활동력 2 · 구단이 동의하면 {POSTING_DAYS}일간 해외 구단과 협상합니다. 1년에 한 번 신청할 수 있습니다.</div></div>
          <button className="btn sm" disabled={!!post} onClick={() => ask({ title: `${p.name}의 포스팅을 신청할까요?`, body: '진행 중인 국내 협상은 중단됩니다. 기한 안에 해외 구단과 계약하지 못하면 현 구단에 남습니다.', yes: '포스팅 신청', run: () => { act((s) => requestPosting(s, p.id)); } })}>{post ?? `신청 · 구단 동의 ${Math.round(postingChance(g, p) * 100)}%`}</button></div></div>}
      <div><h3 style={{ marginBottom: 8 }}>에이전트 재계약</h3><Terms key={p.agent!.end} p={p} renew /></div>
      <div className="row">
        <label className="btn sm" style={{ position: 'relative' }}>사진 등록<input className="sr" type="file" accept="image/*" onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = '';
          if (!f) return;
          try { const url = await shrinkPhoto(f); act((s) => { s.players[p.id].photo = url; }); toast('사진을 등록했습니다.', 'ok'); } catch (err) { toast((err as Error).message, 'bad'); }
        }} /></label>
        {p.photo && <button className="btn sm" onClick={() => act((s) => { delete s.players[p.id].photo; })}>사진 삭제</button>}
        <span className="grow" />
        <button className="btn sm danger" onClick={() => ask({ title: `${josa(p.name, '과/와')}의 계약을 해지할까요?`, body: '되돌릴 수 없습니다. 명성이 1 떨어지고 다른 선수들의 신뢰도도 내려갑니다.', yes: '계약 해지', danger: true, run: () => act((s) => terminate(s, p.id)) })}>에이전트 계약 해지</button>
      </div>
    </>
  );
}
