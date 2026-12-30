import { holdText } from '../engine/hold';
import { cupDef, natSum } from '../engine/intl';
import { natColor, natKit } from './nation';
import { dutyText, nextGo, planBlock, serving, setPlan, smView } from '../engine/duty';
import { applyFa, faAsked, faBlock } from '../engine/fa';
import { LookTag, ProbeBox } from './Probe';
import { clubAt, farmClub, farmTitle } from '../engine/data/farm';
import { farmHope, farmStatus, graduating } from '../engine/minors';
import { mood } from '../engine/restless';
import { ARM, armRole } from '../engine/arms';
import { openTransfer, transferBlock } from '../engine/requests';
import { landCause, landLine, landOrder, landText } from '../engine/taste';
import { directBlock, openDirect } from '../engine/overseas';
import { useState, type CSSProperties } from 'react';
import type { AgentExtra, BatLine, PitLine, Player } from '../engine/types';
import { FEE_MAX, FEE_MIN, REPORT_COST } from '../engine/data/config';
import { clubLogo, HOME, teamName, teamShort } from '../engine/data/teams';
import { ageOf, diffDays, fmtDate, fmtShort, incOf, isPitcher, josa, won } from '../engine/util';
import { ringLeague } from '../engine/rings';
import { marketValue, known, potOf, ratingKeys } from '../engine/value';
import { avg, careerTotal, era, ip, ops, rate3, sumLines, whip } from '../engine/stats';
import { recentLine } from '../engine/recent';
import { found, propose, recruitBlock, recruitChance, recruitFactors, minor, scoutReport, signCost, terminate, visit, visitBlock, wishes } from '../engine/recruiting';
import { meet, meetBlock } from '../engine/management';
import { JOB_MEET } from '../engine/jobs';
import { originOf } from '../engine/skill';
import { raidRisk, riskName } from '../engine/raid';
import { JobMark } from './Job';
import { activeNeg, availableKind, clubYears, longBlock, openNegotiation } from '../engine/negotiation';
import { adaptText, outlook, postingBlock, postingChance, POSTING_DAYS, requestPosting } from '../engine/overseas';
import { TEAM } from '../engine/data/teams';
import { inCurrency, isOpen, leagueOf, LEAGUES } from '../engine/data/overseas';
import { indieId } from '../engine/data/indie';
import { abroadShut, FACTORS, watchersOf } from '../engine/interest';
import { isNative } from '../engine/foreign';
import { ForeignBrief } from './Foreign';
import { optionText } from '../engine/options';
import { assess } from '../engine/scouting';
import { clubRel, moodLevel, trustLevel } from '../engine/relations';
import { PlayerWorks } from './Desk';
import { arcOf, timelineOf } from '../engine/story';
import { stintsOf } from '../engine/clubs';
import { futHonors } from '../engine/futures';
import { adNext, adsOf, quitAd, quitCost } from '../engine/ads';
import { AidDesk, Studio, Versus, WatchRow } from './Studio';
import { CompanyLogo } from './Brand';
import { hasCrest } from './Crest';
import { Cup, cupOf, type CupKind } from './Art';
import { agencyNeeds, needsOf, nowNeeds } from '../engine/needs';
import { Factors, Level, NeedList } from './Needs';
import { Market } from './Market';
import { stageText, youthStage } from '../engine/gems';
import { bodyOf, pitchOf } from '../engine/profile';
import { board, earlyBlock, earlySeat, eligible, expectAt, expectText, sophomore, toggleEarly } from '../engine/draft';
import { devOf } from '../engine/trainee';
import { contractName, kindName, negoName } from '../engine/dealName';
import { AbroadMark, Nat } from './Flag';
import { jobless } from '../engine/rehire';
import { Rehire } from './Rehire';
import { HomeDesk, HomeInfo } from './Homecoming';
import { RecoButton } from './Reco';
import { breakFee, extraOf, extraScore } from '../engine/agentTerms';
import { ClubDesk, ExtraPicker, TermSheet } from './AgentTerms';
import { DutyTag, FaTag, Indie, squadOf, Confirm, Delta, Logo, Modal, Tabs, Team, type Ask } from './parts';
import { RegInfo } from './Reg';
import { Portrait, Wardrobe } from './Portrait';
import { useMobile } from './Mobile';
import { act, closePlayer, go, openEditor, shrinkPhoto, toast, useGame, type CardTab } from './store';

export function agencyLabel(g: ReturnType<typeof useGame>, p: Player) {
  return p.agencyId === 'me' ? g.agency.name : p.agencyId === 'overseas' ? '해외 에이전시' : g.rivals.find((r) => r.id === p.agencyId)?.name ?? '없음';
}

export function PlayerCard({ id, first }: { id: string; first: CardTab }) {
  const g = useGame();
  const p = g.players[id];
  const mine = p?.agencyId === 'me';
  const [tab, setTab] = useState<CardTab>(first);
  const [ask, setAsk] = useState<Ask | null>(null), mob = useMobile();
  if (!p) return null;
  const away = p.status === '해외' && !isNative(p), dev = devOf(g, p);
  const before = stintsOf(g, p).reverse(), crest = serving(p) && p.duty!.sm ? 'SM' : clubAt(p) ?? indieId(p.indie);
  const open = known(p, g.year), body = bodyOf(p), ball = pitchOf(p, open), seat = eligible(p, g.year) && !g.done[`draft:${g.year}`] ? board(g).indexOf(p) : -1;
  const tags = <>
            {mine && <span className="tag gold">소속 선수</span>}{p.injury && <span className="tag bad">{p.injury.name}</span>}{serving(p) ? <DutyTag p={p} /> : p.mil && <span className="tag">{p.mil === 'in' ? '상무 합격' : p.mil === 'SM' ? '상무 지원' : '입대 예정'}</span>}{p.contract?.trainee && <span className="tag">육성선수</span>}{mine && p.rel?.want && <span className="tag bad">이적 희망</span>}<AbroadMark p={p} full /><FaTag p={p} />{p.status !== '프로' && !away && !p.faMarket && <span className="tag">{p.status}</span>}{p.minor && p.status === '해외' && !away && <span className="tag">{p.minor.at ? farmTitle(p.minor.at) : '1군'}</span>}</>;
  const where = p.school ? `${p.school.name} ${p.school.level === '고교' ? p.school.grade + '학년' : `${p.school.grade}학년(대학)`}` : p.indie ? `독립리그 ${p.indie}` : serving(p) && p.duty!.sm ? `${teamName('SM')} (원소속 ${teamName(p.teamId)})` : teamName(clubAt(p)) + (p.status === '프로' && !(serving(p) && p.duty!.sm) ? ` ${squadOf(p)}` : '');
  const badge = crest && (TEAM[crest] || clubLogo(crest) || hasCrest(crest)) && <span className="dcrest" data-army={serving(p) && !p.duty!.sm}><Logo id={crest} size={48} /></span>;
  const skills = <>
              <ProbeBox p={p} />
              {open ? <div className="rates">{ratingKeys(p).map(([k, label]) => {
                const raw = Math.round((p.ratings as unknown as Record<string, number>)[k]);
                return <div key={k} className="rate"><span className="sub">{label}</span><span className="bar"><i style={{ width: `${raw}%` }} /></span><span className="num r">{raw}</span></div>;
              })}</div> : <p className="sub">세부 능력치, 성격, 스카우트 평가는 리포트를 작성하면 볼 수 있습니다.</p>}
              {open && <div><h3>스카우트 평가</h3>{assess(g, p).map((t) => <p key={t}>{t}</p>)}</div>}
              {!open && p.status !== '은퇴' && (
                <div className="row"><button className="btn sm" disabled={g.agency.ap < 1 || g.agency.cash < REPORT_COST} onClick={() => act((s) => scoutReport(s, id))}>리포트 작성 · {won(REPORT_COST)}, 활동력 1</button></div>
              )}
  </>;
  const basic = <>
              {!mob && <><dt>시장 가치</dt><dd className="num b">{won(marketValue(g, p))}</dd></>}
              <dt>인지도</dt><dd className="num">{p.status === '아마추어' && !p.draft ? '프로 지명 후 공개' : p.fame}</dd>
              <dt>국적</dt><dd><Nat n={p.nationality} /></dd>
              <dt>신체</dt><dd className="num">{body.cm}cm, {body.kg}kg</dd>
              {ball && <><dt>구종</dt><dd>{ball.kinds.join(', ')}<br /><span className="sub small">최고 {ball.speed}</span></dd></>}
              {seat >= 0 && <><dt>드래프트 예상</dt><dd>{expectText(expectAt(seat))}</dd></>}
              <dt>거쳐 온 팀</dt><dd>{before.length ? before.map((x, i) => <div key={i} className="was">{x.id ? <Team id={x.id} /> : <span><Indie name={x.name!} /></span>}<span className="sub small num">{x.now ? `${x.from}~현재` : x.from === x.to ? x.to : `${x.from}~${x.to}`}</span></div>) : '없음'}</dd>
  </>, deal = <>
              <dt>구단 계약</dt><dd>{p.contract ? <><b>{contractName(p.contract)}</b><br />{won(p.contract.salary)}<br /><span className="sub small">{p.contract.startYear}~{p.contract.endYear}년{p.contract.endYear < g.year ? ' (만료, 원소속구단과 협상)' : ''}{leagueOf(p.contract.teamId) && <><br />{inCurrency(leagueOf(p.contract.teamId)!, p.contract.salary)}</>}{incOf(p.contract) ? <><br />인센티브 연 최대 {won(incOf(p.contract))}{p.contract.earned ? `, 지금까지 ${won(p.contract.earned)} 달성` : ''}</> : null}{(p.contract.opt || p.contract.out) && <><br />{optionText({ opt: p.contract.opt })}{p.contract.opt && p.contract.out && ', '}{p.contract.out && `${p.contract.out}년 시즌 뒤 옵트아웃`}</>}{p.contract.post && <><br />해외 진출 허용</>}</span></> : '없음'}</dd>
              {p.minor && p.status === '해외' && <><dt>현지 신분</dt><dd>{farmStatus(p)}{!isNative(p) && farmHope(g, p) && <><br /><b className="small">{farmHope(g, p)}</b></>}<br /><span className="sub small">{p.minor.at && p.contract?.up ? `1군에 오르면 있는 동안 연봉 ${won(p.contract.up)}. ` : ''}모구단 {teamName(p.overseas)}</span></dd></>}
              {!!p.minor?.log?.length && p.status === '해외' && <><dt>승격과 이동</dt><dd>{p.minor.log.slice(0, 5).map((x, i) => <div key={i} className="small"><span className="sub num">{fmtDate(x.d)}</span> {x.t}</div>)}</dd></>}
              {p.nextContract && <><dt>다음 계약</dt><dd>{won(p.nextContract.salary)} <span className="sub small">{p.nextContract.startYear}~{p.nextContract.endYear}년</span></dd></>}
              {p.status === '프로' && p.nationality === '대한민국' && <><dt>FA 자격</dt><dd><RegInfo p={p} /></dd><dt>보류권</dt><dd>{p.teamId ? <Team id={p.teamId} /> : '없음'}</dd></>}
  </>, rest = <>
              {p.status === '해외' && p.adapt && !isNative(p) && <><dt>현지 적응</dt><dd>{adaptText(p.adapt.v)} <span className="num sub small">{Math.round(p.adapt.v)}</span></dd></>}
              {isNative(p) ? <><dt>활동 리그</dt><dd>{leagueOf(p.overseas)?.name ?? '없음'}</dd></> : <><dt>1군 경력</dt><dd>{p.service}시즌</dd></>}
              <dt>성격</dt><dd>{open ? p.personality : '미확인'}</dd>
              {p.after ? <><dt>은퇴 후</dt><dd>{p.after.k}<br /><span className="sub small">{p.after.y}년부터{p.after.t && `, ${teamName(p.after.t)}`}</span></dd></> : <><dt>커리어 목표</dt><dd>{open ? p.goal : '미확인'}</dd></>}
              {!!p.favTeams.length && <><dt>희망 구단</dt><dd>{p.favKnown ? p.favTeams.map(teamShort).join(', ') : mine ? '면담으로 확인' : '미확인'}</dd></>}
              {isPitcher(p) && p.status === '프로' && <><dt>보직</dt><dd>{ARM[armRole(p)]} 투수</dd></>}
              {p.nationality === '대한민국' && p.status !== '은퇴' && !isNative(p) && <><dt>선호 리그</dt><dd>{mine || open ? <>{landText(g, p)} <span className="sub small">{landCause(g, p)}</span></> : '미확인'}</dd></>}
              {p.draft && <><dt>드래프트</dt><dd>{p.draft.year}년 {p.draft.round}라운드 {p.draft.pick}순위<br /><span className="sub small">{teamName(p.draft.teamId)}</span></dd></>}
              {dev && <><dt>드래프트</dt><dd>지명받지 못함<br /><b>육성선수로 입단</b><br /><span className="sub small">{dev.year}년 {teamName(dev.teamId)}{p.status === '프로' && !p.contract?.trainee && ', 지금은 정식 선수'}</span></dd></>}
              <dt>에이전시</dt><dd>{agencyLabel(g, p)}</dd>
              {p.status !== '아마추어' && dutyText(g, p) && <><dt>병역</dt><dd>{dutyText(g, p)}</dd></>}
              {p.injury && <><dt>부상</dt><dd className="bad">{fmtShort(p.injury.until)} 복귀 예정</dd></>}
  </>;
  const bond = tab === 'info' && mine && <>{p.rel && <Bond p={p} />}<PlayerWorks p={p} /></>;
  return (
    <Modal label={`${p.name} 선수 정보`} onClose={closePlayer}>
      {mob ? <><div className="dhead m-ph" data-abroad={away}><Portrait p={p} size={72} /><div className="grow"><h2>{p.name} <span className="tag">{p.pos}</span></h2><p className="sub small">{where}</p><p className="sub small"><Nat n={p.nationality} />, {ageOf(g, p)}세, {p.hand}{p.no !== undefined && <span className="num">, No. {p.no}</span>}</p></div>{badge}<button type="button" className="m-x" aria-label="닫기" onClick={closePlayer}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button><div className="row m-tags">{tags}{p.status !== '은퇴' && <button type="button" className="link" onClick={() => openEditor({ id })}>에디터</button>}</div></div>
        <dl className="m-strip"><div><dt>OVR</dt><dd>{p.ovr}</dd></div>{potOf(p) !== null && <div><dt>POT</dt><dd className="gold">{potOf(p)}</dd></div>}<div><dt>지난해 대비</dt><dd><Delta p={p} /></dd></div><div><dt>시장 가치</dt><dd>{won(marketValue(g, p))}</dd></div></dl></> : <div className="dhead" data-abroad={away}>
        <Portrait p={p} size={64} />
        <div className="grow">
          <div className="row"><h2 style={{ fontSize: 19 }}>{p.name}</h2>{p.no !== undefined && <span className="num sub">No. {p.no}</span>}<span className="tag">{p.pos}</span>
            {tags}</div>
          <div className="sub small">{where} · {ageOf(g, p)}세 · <Nat n={p.nationality} /> · {p.hand}</div>
        </div>
        {badge}{p.status !== '은퇴' && <button className="btn sm" onClick={() => openEditor({ id })}>에디터</button>}<button className="btn sm" onClick={closePlayer}>닫기</button>
      </div>}
      <Tabs label="선수 정보" value={tab} onChange={setTab} tabs={[['info', '프로필'], ['record', '커리어 기록'], ['deal', mine ? '계약 관리' : '영입']]} />
      <div className="dbody">
        {!mob && bond}
        {tab === 'info' && mob && <>
          <section className="m-sec"><h3>능력치</h3><div className="stack">{skills}</div></section>
          <section className="m-sec"><h3>계약</h3><dl className="kv">{deal}</dl></section>
          {bond && <section className="m-sec"><h3>관계와 업무</h3><div className="stack">{bond}</div></section>}
          <section className="m-sec"><h3>프로필</h3><dl className="kv">{basic}{rest}</dl><details><summary>프로필 사진</summary><Wardrobe key={p.id} p={p} /></details></section></>}
        {tab === 'info' && !mob && (
          <div className="half">
            <div className="stack">
              <Wardrobe key={p.id} p={p} />
              <div className="row" style={{ gap: 26 }}>
                <div><div className="sub small">능력치 OVR</div><b className="num" style={{ fontSize: 22 }}>{p.ovr}</b></div>
                {potOf(p) !== null && <div><div className="sub small">잠재력 POT</div><b className="num gold" style={{ fontSize: 22 }}>{potOf(p)}</b></div>}
                <div><div className="sub small">지난해 말 대비</div><b style={{ fontSize: 22 }}><Delta p={p} /></b></div>
              </div>
              {skills}
            </div>
            <dl className="kv" style={{ alignContent: 'start' }}>
              {basic}{deal}{rest}
            </dl>
          </div>
        )}
        {tab === 'info' && !!needsOf(g, p).length && <div><h3>요구 조건</h3><NeedList p={p} list={mine ? nowNeeds(g, p) : needsOf(g, p)} /><p className="sub small">나이, 계약, 부상, 결혼 같은 상황에 따라 달라집니다.{mine && ' 채워 주면 신뢰도가 오르고, 필수 조건을 놓치면 떨어집니다.'} 출전 기회와 주전 자리는 구단이 정하므로 보장할 수 없습니다.</p></div>}
        {tab !== 'record' && isNative(p) && p.status === '해외' && !(tab === 'deal' && mine) && <ForeignBrief p={p} />}
        {tab === 'info' && <HomeInfo p={p} />}
        {tab === 'info' && <Abroad p={p} />}
        {tab === 'info' && (p.status === '프로' || p.status === '해외' || p.status === '무소속') && <Market key={p.id} p={p} />}
        {tab === 'record' && <Records p={p} />}
        {tab === 'deal' && (mine ? <Manage p={p} ask={setAsk} /> : <Recruit p={p} />)}
      </div>
      <Confirm ask={ask} onClose={() => setAsk(null)} />
    </Modal>
  );
}

/** 해외 구단의 관심 단계와 관찰 기록 */
function Abroad({ p }: { p: Player }) {
  const g = useGame(), list = watchersOf(g, p);
  if (p.nationality !== '대한민국' || (p.status !== '프로' && p.status !== '무소속') || (!list.length && !p.watch?.log.length)) return null;
  return (
    <div><h3>해외 구단의 관심</h3>
      <ul className="items watch">{list.slice(0, 5).map((x) => <WatchRow key={x.id} p={p} x={x} />)}</ul>
      {!!p.watch?.log.length && <details><summary>최근 관찰 기록</summary>{p.watch.log.map((x, i) => <p key={i} className="small"><span className="sub num">{fmtDate(x.d)}</span> {x.t}</p>)}</details>}
      <details><summary>리그별 이동 조건</summary>{Object.values(LEAGUES).filter((L) => isOpen(L.id)).map((L) => <p key={L.id} className="small"><b>{L.country}</b> 1군 기준 기량 OVR {L.bar}. {L.rule}. 최장 {L.years}년, 최저 연봉 {won(L.min)}({inCurrency(L, L.min)}). {L.posting ? '포스팅과 FA 모두 가능' : '소속팀이 없는 선수만 영입'}</p>)}</details>
      <p className="sub small">기준 기량을 넘고 관심이 높아도 계약 제안이 온다는 보장은 없습니다. {FACTORS}에 따라 매달 달라집니다.</p>
    </div>
  );
}
/** FA 신청 칸. 신청할 수 없으면 버튼에 이유를 적는다 */
function FaApply({ p, ask }: { p: Player; ask: (a: Ask) => void }) {
  const g = useGame();
  if (p.status !== '프로' || p.nationality !== '대한민국' || !p.contract) return null;
  const why = faBlock(g, p), on = !why && faAsked(g, p);
  return <div className="row"><div className="grow"><b>FA 신청</b> {on && <span className="tag gold">신청함</span>}<div className="sub small">{on ? '11월 10일에 승인되고 11월 11일부터 모든 구단과 협상합니다. 승인 전날까지 취소할 수 있습니다.' : '자격을 채우고 구단 계약이 끝나는 해에 11월 9일까지 신청합니다. 활동력은 들지 않습니다.'}</div></div>
    {on ? <button className="btn sm" onClick={() => act((s) => applyFa(s, p.id, false))}>신청 취소</button>
      : <button className="btn sm" disabled={!!why} onClick={() => ask({ title: `${p.name}의 FA를 신청할까요?`, body: '11월 10일에 승인되면 원소속구단을 떠나 모든 구단과 협상합니다. 원소속구단과 다시 계약할 수도 있습니다. 그 전에 구단과 다음 시즌 계약을 맺으면 신청은 효력이 없습니다.', yes: 'FA 신청', run: () => { act((s) => applyFa(s, p.id, true)); } })}>{why ?? 'FA 신청'}</button>}</div>;
}
/** 비FA 다년계약 칸. 누르면 협상만 열리고 계약은 협상 화면에서 승인한다 */
function LongDeal({ p, go }: { p: Player; go: () => void }) {
  const g = useGame(); if (p.status !== '프로' || p.nationality !== '대한민국' || !p.contract || !p.teamId) return null;
  const why = longBlock(g, p), max = clubYears(g, p, p.teamId), neg = activeNeg(g, p.id);
  return <div className="row"><div className="grow"><b>비FA 다년계약</b>{p.contract.type === '다년' && <> <span className="tag gold">{p.contract.endYear}년까지</span></>}<div className="sub small">FA가 되기 전에 원소속구단과 여러 해 계약을 맺습니다. {max > 1 ? `구단은 최대 ${max}년을 생각합니다. ` : ''}계약 마지막 해 2~10월에 논의하거나, 12~1월 연봉 협상에서 기간을 고릅니다. 팀의 핵심 선수에게는 구단이 먼저 제안합니다.</div></div>
    <button className="btn sm" disabled={!!why} onClick={() => { const r = neg ?? act((s) => openNegotiation(s, p.id)); if (r && typeof r !== 'string') go(); }}>{why ?? (neg ? '협상 화면으로' : '다년계약 논의')}</button></div>;
}
/** 병역 칸. 상무 지원과 현역 입대는 12월 1일 전까지 취소할 수 있다 */
function Duty({ p, ask }: { p: Player; ask: (a: Ask) => void }) {
  const g = useGame(), t = dutyText(g, p);
  if (!t || p.status === '아마추어' || p.duty?.done || /^군필/.test(t)) return null;
  if (p.duty?.until) return <div className="row"><div className="grow"><b>병역</b> <span className="tag gold">{p.duty.sm ? '상무' : '현역'}</span><div className="sub small">{t}. 그때까지 연봉과 수수료가 들어오지 않고, {p.contract ? `구단 계약은 전역 뒤 ${p.contract.endYear}년까지 이어집니다.` : '새 구단과 협상할 수 없습니다.'}</div></div></div>;
  const sm = planBlock(g, p, 'SM'), army = planBlock(g, p, 'army');
  const rule = p.status === '프로' ? '구단 계약은 멈췄다가 전역 뒤 이어지고, 올해 끝나는 계약은 같은 연봉으로 전역하는 해까지 이어집니다. ' : '전역할 때까지 새 구단과 협상할 수 없습니다. ';
  return <div className="row"><div className="grow"><b>병역</b> {p.mil && <span className="tag gold">{p.mil === 'in' ? '상무 합격' : p.mil === 'SM' ? '상무 지원함' : '현역 입대 예정'}</span>}<div className="sub small">{t}. {p.mil ? '입대 전날까지 취소할 수 있습니다.' : sm ? '' : `상무 합격 전망 ${smView(g, p)}.`}</div></div>
    {p.mil ? <button className="btn sm" onClick={() => act((s) => setPlan(s, p.id, null))}>신청 취소</button> : <>
      <button className="btn sm" disabled={!!sm} onClick={() => ask({ title: `${p.name}, 상무에 지원할까요?`, body: `11월 20일에 결과가 나오고, 합격하면 ${nextGo(g)}에 입대해 18개월 동안 퓨처스리그에서 뛰며 실력을 이어 갑니다. 복무하는 동안 연봉과 수수료가 없습니다. ${rule}진행 중인 협상은 입대하는 날 끝납니다.`, yes: '상무 지원', run: () => { act((s) => setPlan(s, p.id, 'SM')); } })}>{sm ? `상무: ${sm}` : '상무 지원'}</button>
      <button className="btn sm" disabled={!!army} onClick={() => ask({ title: `${p.name}, 현역으로 입대할까요?`, body: `${nextGo(g)}에 입대해 18개월 동안 복무합니다. 경기에 나서지 못해 실력이 거의 늘지 않고, 연봉과 수수료도 없습니다. ${rule}진행 중인 협상은 입대하는 날 끝납니다.`, yes: '현역 입대', run: () => { act((s) => setPlan(s, p.id, 'army')); } })}>{army ? `현역: ${army}` : '현역 입대'}</button></>}</div>;
}
/** 관계 수치. 소속 선수만 가진다 */
function Bond({ p }: { p: Player }) {
  const g = useGame(), r = p.rel!, m = mood(g, p);
  const rows: [string, number, string, string][] = [['에이전트 신뢰도', Math.round(p.trust), trustLevel(Math.round(p.trust)), '면담, 계약 결과, 요청 처리, 성적에 따라 변합니다. 낮으면 재계약을 거부할 수 있습니다.'], ['연봉·계약 만족도', Math.round(r.deal), moodLevel(Math.round(r.deal)), '연봉이 활약과 비슷한 선수에 어울리는지, 우리 수수료가 적당한지를 봅니다.'], ...(p.status === '프로' ? [['구단 만족도', Math.round(r.club), moodLevel(Math.round(r.club)), '출전 기회, 팀 성적, 희망 구단인지에 따라 변합니다.'], ['출전 만족도', Math.round(r.play ?? 50), moodLevel(Math.round(r.play ?? 50)), '1군에 있는지, 경기에 얼마나 나서는지를 봅니다. 다친 동안에는 변하지 않습니다.']] as [string, number, string, string][] : []), ['커리어 만족도', Math.round(r.career ?? 50), moodLevel(Math.round(r.career ?? 50)), '나이에 맞는 자리에 있는지, 최근 수상과 목표 달성이 있었는지를 봅니다.']];
  return <div className="bond">{rows.map(([label, v, level, hint]) => <div key={label} title={hint}><div className="hd"><span className="sub">{label}</span><span><b className="num">{v}</b> <span className={`small ${v >= 60 ? 'good' : v < 40 ? 'bad' : 'sub'}`}>{level}</span></span></div><div className="bar"><i style={{ width: `${v}%`, background: v >= 60 ? 'var(--good)' : v < 40 ? 'var(--bad)' : 'var(--gold)' }} /></div></div>)}
    <p className="sub small">{p.status === '프로' && `${teamName(p.teamId)}의 우리 회사에 대한 호감 ${Math.round(clubRel(g, p.teamId))}. `}{r.promise && `약속: ${r.promise.kind === 'raise' ? '다음 협상에서 연봉 10% 이상 인상' : `${fmtShort(r.promise.by)}까지 포스팅 신청`}. `}{r.exit && r.exit === p.teamId && '계약이 끝나면 새 팀을 찾고 싶어 합니다. '}{r.suitor && `${g.rivals.find((x) => x.id === r.suitor!.agencyId)?.name ?? '다른 에이전시'}의 제안을 마음에 두고 있습니다.`}</p>
    {m && <p className={m.want ? 'warn small' : 'sub small'}>{m.text}</p>}
    {r.raid && <p className="warn small">{g.rivals.find((x) => x.id === r.raid!.agencyId)?.name ?? '다른 에이전시'}에서 이적을 제안했습니다. {fmtShort(r.raid.by)}까지 결정합니다. 지금은 <b>{riskName(raidRisk(g, p))}</b>. 면담으로 신뢰도를 높이거나 처리할 일에서 답할 수 있습니다.</p>}</div>;
}
function Story({ p }: { p: Player }) {
  const g = useGame(), a = arcOf(g, p), list = timelineOf(g, p);
  if (!a && !list.length) return null;
  return <section><h3>커리어 타임라인</h3>{a && <p style={{ margin: '4px 0' }}><span className="tag gold">{a.name}</span> {a.text}</p>}<ol className="lg-time" style={{ padding: '6px 0' }}>{list.map((x, i) => <li key={i}><span className="num sub">{x.date.slice(0, 7).replace('-', '.')}</span><span>{x.text}</span></li>)}</ol></section>;
}
function Ads({ p, ask }: { p: Player; ask: (a: Ask) => void }) {
  const g = useGame(), list = [...adsOf(g, p.id)].reverse();
  if (!list.length) return null;
  return <div><h3 style={{ marginBottom: 6 }}>광고 계약</h3><ul className="items">{list.map((a) => <li key={a.id} className="row" style={{ padding: '8px 0', flexWrap: 'nowrap' }}><CompanyLogo name={a.name} size={42} /><div className="grow"><b>{a.name}</b> <span className="sub small">{a.kind}, {fmtDate(a.end)}까지</span><div className="small">총액 {won(a.total)}. 지금까지 선수 {won(a.earned)}, 수수료 {won(a.fee)}</div>{!!a.shoots?.length && <div className="sub small">촬영 {a.shoots.map(fmtShort).join(', ')}{a.only && ', 독점'}</div>}</div>{a.status === '진행' && <button className="btn sm" onClick={() => ask({ title: `${a.name} 광고를 해지할까요?`, body: `남은 지급은 받지 못합니다. ${quitCost(a) ? `위약금 ${won(quitCost(a))}은 선수가 부담합니다. ` : ''}선수의 계약 만족도와 신뢰도가 조금 내려갑니다.`, yes: '광고 해지', danger: true, run: () => act((s) => quitAd(s, a.id)) })}>해지</button>}<span className={`tag ${a.status === '진행' ? 'gold' : ''}`}>{adNext(a)}</span></li>)}</ul></div>;
}

/** 1.41.1까지 2군 투수의 승패와 세이브는 기록하지 않았다. 없는 기록을 0으로 보이지 않게 한다 */
const unkept = (l: PitLine, lo?: boolean) => !!lo && l.g >= 5 && !(l.w + l.l + l.sv + l.hld);
type Line = BatLine | PitLine;
type Level = '1군' | '2군' | '해외' | '하부리그' | '포스트시즌';
interface RecRow { key: string; y: number; at: Level; now?: boolean; team: string | null; line: Line; ovr?: number }
/** 시즌 표의 칸. main은 휴대폰에서 늘 보이는 칸, best는 1군 최고 시즌을 금색으로 표시하는 칸 */
interface Col { l: string; v: (x: Line, no: boolean) => string | number; main?: boolean; best?: 1 | -1; n?: (x: Line) => number }
const B = (x: Line) => x as BatLine, P = (x: Line) => x as PitLine;
const BAT_COLS: Col[] = [
  { l: '경기', v: (x) => x.g, main: true }, { l: '타석', v: (x) => B(x).pa }, { l: '타율', v: (x) => rate3(avg(B(x))), main: true, best: 1, n: (x) => avg(B(x)) }, { l: '안타', v: (x) => x.h }, { l: '홈런', v: (x) => x.hr, main: true, best: 1, n: (x) => x.hr },
  { l: '타점', v: (x) => B(x).rbi, main: true, best: 1, n: (x) => B(x).rbi }, { l: '득점', v: (x) => x.r }, { l: '도루', v: (x) => B(x).sb }, { l: '볼넷', v: (x) => x.bb }, { l: '삼진', v: (x) => x.so }, { l: 'OPS', v: (x) => rate3(ops(B(x))), main: true, best: 1, n: (x) => ops(B(x)) },
];
/** 불펜 투수는 승패 대신 세이브와 홀드를 앞세운다 */
const pitCols = (pen: boolean): Col[] => [
  { l: '경기', v: (x) => x.g }, { l: 'ERA', v: (x) => era(P(x)).toFixed(2), main: true, best: -1, n: (x) => era(P(x)) }, { l: '승', v: (x, no) => (no ? '-' : P(x).w), main: !pen, best: pen ? undefined : 1, n: (x) => P(x).w }, { l: '패', v: (x, no) => (no ? '-' : P(x).l), main: !pen },
  { l: '세이브', v: (x, no) => (no ? '-' : P(x).sv), main: pen, best: pen ? 1 : undefined, n: (x) => P(x).sv }, { l: '홀드', v: (x, no) => (no ? '-' : P(x).hld), main: pen, best: pen ? 1 : undefined, n: (x) => P(x).hld }, { l: '이닝', v: (x) => ip(P(x).outs), main: true }, { l: '탈삼진', v: (x) => x.so, main: true, best: 1, n: (x) => x.so }, { l: '볼넷', v: (x) => x.bb }, { l: 'WHIP', v: (x) => whip(P(x)).toFixed(2) },
];
/** 가장 최근 시즌의 핵심 성적. 1군이면 통산 기록을 함께 적는다 */
function Latest({ p }: { p: Player }) {
  const g = useGame(), r = recentLine(g, p);
  if (!r) return null;
  const l = r.pit, b = r.bat, all = careerTotal(p), more = r.at === '1군' && p.career.filter((c) => c.bat || c.pit).length + (p.bat || p.pit ? 1 : 0) > 1, T = more && all.pit, C = more && all.bat;
  const big: [string, string, string | false | undefined][] = l ? [['평균자책점', era(l).toFixed(2), T && era(T).toFixed(2)], ['WHIP', whip(l).toFixed(2), T && whip(T).toFixed(2)]] : [['타율', rate3(avg(b!)), C && rate3(avg(C))], ['OPS', rate3(ops(b!)), C && rate3(ops(C))]];
  const facts: [string, string | number][] = l ? [['이닝', ip(l.outs)], ['탈삼진', l.so], ...(unkept(l, r.at !== '1군') ? [] : [['승', l.w], ['패', l.l]] as [string, number][]), ...(l.sv ? [['세이브', l.sv] as [string, number]] : []), ...(l.hld ? [['홀드', l.hld] as [string, number]] : [])] : [['홈런', b!.hr], ['타점', b!.rbi], ['안타', b!.h], ['득점', b!.r], ['도루', b!.sb]];
  return <section className="rnow"><div className="hd"><h3>{r.y === g.year ? '올해 성적' : `${r.y}년 성적`}</h3><span className="sub small">{r.at}, {(l ?? b)!.g}경기</span></div>
    <div className="rnow-b"><dl className="big">{big.map(([k, v, c]) => <div key={k}><dt>{k}</dt><dd>{v}</dd>{c && <dd className="sub small">통산 {c}</dd>}</div>)}</dl><dl className="etc">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></div></section>;
}
/** 시즌별 성적. 리그별로 나눠 보고, 고른 리그의 통산을 맨 아래에 적는다 */
function Seasons({ p }: { p: Player }) {
  const g = useGame(), pit = isPitcher(p), [at, setAt] = useState<Level | '전체'>('전체'), [all, setAll] = useState(false);
  const rows: RecRow[] = [], add = (key: string, y: number, lv: Level, team: string | null, line?: Line, ovr?: number, now?: boolean) => { if (line) rows.push({ key, y, at: lv, team, line, ovr, now }); };
  add('c', g.year, '1군', p.teamId, pit ? p.pit : p.bat, p.ovr, true);
  if (p.status === '프로') add('cm', g.year, '2군', p.duty?.sm && p.duty.until ? 'SM' : p.teamId, pit ? p.minorPit : p.minorBat, p.bat || p.pit ? undefined : p.ovr, true);
  add('ps', g.year, '포스트시즌', p.teamId, pit ? p.psPit : p.psBat, undefined, true);
  if (p.status === '해외' && p.overseas) add('of', g.year, '하부리그', clubAt(p), pit ? p.minorPit : p.minorBat, p.osBat || p.osPit ? undefined : p.ovr, true);
  add('os', g.year, '해외', p.overseas ?? null, pit ? p.osPit : p.osBat, p.ovr, true);
  [...p.career].reverse().forEach((c) => {
    add(`${c.year}o`, c.year, '해외', c.overseas ?? null, pit ? c.osPit : c.osBat, c.ovr);
    add(`${c.year}`, c.year, '1군', c.teamId, pit ? c.pit : c.bat, c.ovr);
    add(`${c.year}m`, c.year, c.overseas ? '하부리그' : '2군', c.overseas ? (c.farm ? farmClub(c.overseas, c.farm).id : c.overseas) : c.mil === 'SM' ? 'SM' : c.teamId, pit ? c.minorPit : c.minorBat, !c.osBat && !c.osPit && !c.bat && !c.pit ? c.ovr : undefined);
  });
  if (!rows.length) return <p className="sub">아직 프로 기록이 없습니다.</p>;
  const levels = (['1군', '해외', '2군', '하부리그', '포스트시즌'] as Level[]).filter((x) => rows.some((r) => r.at === x)), cur = at !== '전체' && levels.includes(at) ? at : '전체', list = cur === '전체' ? rows : rows.filter((r) => r.at === cur);
  const lost = (r: RecRow) => pit && unkept(r.line as PitLine, r.at === '2군' || r.at === '하부리그');
  const sums = (cur === '전체' ? levels.filter((x) => x === '1군' || x === '해외') : [cur]).map((x) => { const l = rows.filter((r) => r.at === x); return { x, n: new Set(l.map((r) => r.y)).size, no: l.some(lost), line: sumLines<Line>(l.map((r) => r.line))! }; }).filter((x) => x.n > 1 || cur !== '전체');
  const top = rows.filter((r) => r.at === '1군'), sum = sumLines<Line>(top.map((r) => r.line)), cols = pit ? pitCols(!!sum && P(sum).sv + P(sum).hld > P(sum).w + P(sum).l) : BAT_COLS;
  // 최고 시즌은 어느 정도 출전한 1군 시즌이 둘 이상일 때만 고른다
  const full = top.filter((r) => (pit ? P(r.line).outs >= 90 : B(r.line).pa >= 150)), best = cols.map((c) => { if (!c.best || !c.n || full.length < 2) return null; const v = full.map((r) => c.n!(r.line) * c.best!), m = Math.max(...v); return m === 0 && c.best > 0 ? null : m; });
  const showOvr = list.filter((r) => r.ovr !== undefined).length > 1, gold = list.some((r) => full.includes(r)) && best.some((x) => x !== null);
  return <section className="recwrap"><div className="hd rhd"><h3>시즌별 성적</h3>{levels.length > 1 && <div className="rseg" role="group" aria-label="리그 고르기">{(['전체', ...levels] as const).map((x) => <button key={x} type="button" aria-pressed={cur === x} onClick={() => setAt(x)}>{x}</button>)}</div>}</div>
    <div className="scroll"><table className="rectab" data-all={all}>
      <thead><tr><th>시즌</th><th>소속</th>{showOvr && <th className="r">OVR</th>}{cols.map((c) => <th key={c.l} className="r">{c.l}</th>)}</tr></thead>
      <tbody>{list.map((r) => <tr key={r.key} className={r.at === '1군' || r.at === '해외' ? '' : 'lo'}><td className="yr"><b>{r.y}</b> <span className="sub small">{r.at}{r.now && ', 올해'}</span></td><td className="tm"><Team id={r.team} /></td>{showOvr && <td className="r x" data-l="OVR">{r.ovr ?? ''}</td>}{cols.map((c, i) => <td key={c.l} data-l={c.l} className={`r${c.main ? '' : ' x'}${best[i] !== null && full.includes(r) && c.n!(r.line) * c.best! === best[i] ? ' top1' : ''}`}>{c.v(r.line, lost(r))}</td>)}</tr>)}
        {sums.map((r) => <tr key={r.x} className="sum"><td className="yr"><b>{r.x} 통산</b> <span className="sub small">{r.n}시즌</span></td><td className="tm" />{showOvr && <td className="r x none" />}{cols.map((c) => <td key={c.l} data-l={c.l} className={`r${c.main ? '' : ' x'}`}>{c.v(r.line, r.no)}</td>)}</tr>)}</tbody></table></div>
    <div className="rfoot">{gold && <span className="sub small"><i className="gdot" />1군 개인 최고 기록</span>}<button type="button" className="btn sm rall" aria-pressed={all} onClick={() => setAll(!all)}>{all ? '주요 기록만 보기' : '모든 기록 보기'}</button></div></section>;
}
/** 국가대표 통산. 이 자리의 사진만 대표팀 유니폼을 입는다 */
function NatCareer({ p }: { p: Player }) {
  const x = natSum(p), [a, b] = natColor(p.nationality), l = [x.win && `우승 ${x.win}회`, x.medal && `은·동메달 ${x.medal}개`, x.mvp && `대회 MVP ${x.mvp}회`].filter(Boolean);
  return <div className="natc" style={{ '--n1': a, '--n2': b } as CSSProperties}><Portrait p={p} size={64} wear={natKit(p.nationality)} /><div><b>{x.cups}개 대회 출전{l.length ? `, ${l.join(', ')}` : ''}</b>
    {x.bat && <span className="num">{x.bat.ab}타수 {x.bat.h}안타, 타율 {rate3(x.bat.h / Math.max(1, x.bat.ab))}, {x.bat.hr}홈런 {x.bat.rbi}타점</span>}
    {x.pit && <span className="num">{ip(x.pit.outs)}이닝, 평균자책 {((x.pit.er * 27) / Math.max(1, x.pit.outs)).toFixed(2)}, {x.pit.so}탈삼진 {x.pit.w}승 {x.pit.sv}세이브</span>}
    {!!x.miss && <span className="sub small">예전 대회 {x.miss}개는 합계에 넣지 않았습니다.</span>}</div></div>;
}
function Records({ p }: { p: Player }) {
  const g = useGame(), fut = futHonors(g, p.id), stage = youthStage(p), school = [...(stage && (p.minorBat || p.minorPit) ? [{ y: g.year, at: stage.at, ovr: p.ovr, t: stageText(p) }] : []), ...[...(p.youth ?? [])].reverse()];
  const by = new Map<string, string[]>(); for (const a of p.awards) by.set(a.slice(5), [...(by.get(a.slice(5)) ?? []), a.slice(0, 4)]);
  return (
    <div className="rec">
      <Latest p={p} />
      <Seasons p={p} />
      {!!p.recent?.length && <section><h3>최근 경기</h3><ul className="rgame">{p.recent.map((r, i) => { const [d, o, t2] = r.split('|'); return <li key={i}><span className="sub num">{fmtShort(d)}</span><span className="sub">{teamShort(o)}전</span><span>{t2}</span></li>; })}</ul></section>}
      {(!!p.awards.length || !!fut.length) && <section><h3>수상</h3><CupRow awards={p.awards} />{!!by.size && <ul className="rgame aw">{[...by].map(([k, y]) => <li key={k}><b>{k}</b><span className="sub num">{y.join(', ')}</span></li>)}</ul>}{!!fut.length && <p className="small"><span className="sub">{HOME.FUT}</span> {fut.map((x) => `${x.y} ${x.k}(${x.t})`).join(', ')}</p>}</section>}
      {!!p.rings?.length && <section><h3>리그 우승 <span className="gold">{p.rings.length}회</span></h3><ul className="rgame aw">{[...new Set(p.rings.map((r) => r.t))].map((t) => <li key={t}><b><Team id={t} /> <span className="sub small">{ringLeague(t)}</span></b><span className="sub num">{p.rings!.filter((r) => r.t === t).map((r) => r.y).sort().join(', ')}</span></li>)}</ul></section>}
      {!!p.intl?.length && <section><h3>국가대표</h3><NatCareer p={p} /><dl className="kv youth">{[...p.intl].reverse().map((c) => <div key={`${c.y}${c.k ?? ''}`} style={{ display: 'contents' }}><dt>{c.y} {cupDef(c).short} <span className={/우승$|메달$/.test(c.r) ? 'gold' : ''}>{c.r}</span>{c.mvp && <span className="tag gold" style={{ marginLeft: 6 }}>MVP</span>}</dt><dd>{c.t}{!!c.d && <span className="sub small"> FA 등록일 +{c.d}일</span>}</dd></div>)}</dl></section>}
      {!!school.length && <section><h3>학교·독립리그 기록</h3><dl className="kv youth">{school.map((y, i) => <div key={i} style={{ display: 'contents' }}><dt>{y.y}년 {y.at}</dt><dd>{y.t} <span className="sub small num">OVR {y.ovr}</span></dd></div>)}</dl></section>}
      {!!p.cups?.length && <section><h3>고교야구 대회</h3><dl className="kv youth">{[...p.cups].reverse().map((c) => <div key={c.y + c.n} style={{ display: 'contents' }}><dt>{c.y}년 {c.n} <span className={c.r === '우승' ? 'gold' : ''}>{c.r}</span>{c.mvp && <span className="tag gold" style={{ marginLeft: 6 }}>MVP</span>}</dt><dd>{c.t}</dd></div>)}</dl></section>}
      <Story p={p} />
      {!!p.injuries.length && <section><h3>부상 이력</h3><ul className="rgame">{p.injuries.map((x, i) => <li key={i}><span className="sub num">{fmtDate(x.from)}</span><span>{x.name}</span><span className="sub">{x.days}일</span></li>)}</ul></section>}
      {!p.awards.length && !fut.length && !p.injuries.length ? <p className="sub small">수상 경력과 부상 이력이 없습니다.</p> : !p.awards.length && !fut.length ? <p className="sub small">수상 경력이 없습니다.</p> : !p.injuries.length ? <p className="sub small">부상 이력이 없습니다.</p> : null}
    </div>
  );
}

/** 받은 상의 트로피. 같은 종류는 한 번만 그리고 횟수를 적는다 */
function CupRow({ awards }: { awards: string[] }) {
  const by = new Map<CupKind, string[]>(); for (const a of awards) { const k = cupOf(a); if (k) by.set(k, [...(by.get(k) ?? []), a]); }
  return by.size ? <div className="shelf2">{[...by].map(([k, l]) => <div key={k}><Cup kind={k} h={72} /><span><b>{k === 'glove' ? '베스트9' : [...new Set(l.map((a) => a.slice(5)))].join(', ')}{l.length > 1 && ` ${l.length}회`}</b><span className="sub small num">{l.map((a) => a.slice(0, 4)).join(', ')}</span></span></div>)}</div> : null;
}
function Terms({ p, renew }: { p: Player; renew?: boolean }) {
  const g = useGame();
  const w = wishes(g, p);
  const [fee, setFee] = useState(p.promised?.fee ?? w.fee);
  const [years, setYears] = useState(p.promised?.years ?? w.years);
  const [extra, setExtra] = useState<AgentExtra>(renew ? extraOf(p.agent, p) : {});
  const stop = recruitBlock(g, p);
  const cost = signCost(p);
  const sure = p.promised && fee <= p.promised.fee && years === p.promised.years && extraScore(p, fee, extra) >= 0 && diffDays(p.promised.date, g.date) <= 7;
  const prob = sure ? 1 : recruitChance(g, p, fee, years, extra);
  const needs = agencyNeeds(g, p, fee, w.fee), meetNo = visitBlock(g, p);
  const rival = p.rivalBid && g.rivals.find((r) => r.id === p.rivalBid!.agencyId);
  if (!stop && !found(p)) return <div className="stack"><p>아직 스카우팅하지 않은 선수입니다. 리포트를 작성하거나 발굴 의뢰로 찾아내면 영입을 제안할 수 있습니다.</p><div className="row"><button className="btn pri" disabled={g.agency.ap < 1 || g.agency.cash < REPORT_COST} onClick={() => act((s) => scoutReport(s, p.id))}>스카우팅 리포트 작성 · {won(REPORT_COST)}</button><span className="sub small">활동력 1. 작성하면 선수 발굴 목록에도 나옵니다.</span></div></div>;
  return (
    <div className="stack">
      <dl className="kv" style={{ maxWidth: 380 }}>
        {!renew && <><dt>POT 조사</dt><dd><LookTag p={p} /></dd></>}{!stop && <><dt>{renew ? '재계약 난이도' : '영입 난이도'}</dt><dd className="b"><Level odds={prob} /></dd></>}
        <dt>선수의 요구</dt><dd>수수료 {w.fee}% 이하, {w.years}년</dd>
        {!renew && minor(p) && <><dt>보호자 동의</dt><dd>필요 <span className="sub small">{p.tie ? '만난 적이 있어 받기 쉽습니다' : '먼저 만나면 받기 쉽습니다'}</span></dd></>}
        <dt>중요하게 보는 것</dt><dd>{p.priority}</dd>
        {!renew && <><dt>현 에이전시</dt><dd>{agencyLabel(g, p)}{p.agent ? <span className="sub small"> ({fmtDate(p.agent.end)}까지)</span> : ''}</dd></>}
      </dl>
      {!!needs.length && <div><h3>요구 조건</h3><NeedList p={p} list={needs} /><p className="sub small">우리 회사의 성장 단계와 실적으로 판단합니다. 회사가 성장하거나 수수료를 낮추면 채울 수 있습니다.</p></div>}
      {!renew && <div className="row"><div className="grow"><b>관계 쌓기</b> <span className="num sub">{p.tie ?? 0} / 100</span><div className="sub small">만나서 이야기를 나눕니다. 가까워질수록 영입이 쉬워집니다. 2주에 한 번, 활동력 1</div></div><button className="btn sm" disabled={!!meetNo} onClick={() => act((s) => visit(s, p.id))}>{meetNo ?? '만나기'}</button></div>}
      {rival && <p className="warn">{josa(rival.name, '이/가')} 수수료 {p.rivalBid!.fee}%를 제시했습니다. {p.rivalBid!.others && ` ${p.rivalBid!.others.map((o) => `${g.rivals.find((r) => r.id === o.agencyId)?.name ?? '다른 회사'}(${o.fee}%)`).join(', ')}도 경쟁하고 있습니다.`} 오늘 안에 다시 제안하지 않으면 선수를 놓칩니다.</p>}
      {rival && !stop && <Versus p={p} r={rival} fee={fee} />}
      {p.promised && !stop && <p className="warn">선수가 수수료 {p.promised.fee}%, {p.promised.years}년이면 계약하겠다고 했습니다.</p>}
      {!stop && <ExtraPicker p={p} fee={fee} x={extra} set={setExtra} />}
      {stop ? <p className="sub">{stop}</p> : (
        <div className="row" style={{ alignItems: 'end' }}>
          <label className="field"><span>수수료</span><select value={fee} onChange={(e) => setFee(Number(e.target.value))}>{Array.from({ length: (FEE_MAX - FEE_MIN) * 2 + 1 }, (_, i) => FEE_MIN + i / 2).map((f) => <option key={f} value={f}>{f}%</option>)}</select></label>
          <label className="field"><span>기간</span><select value={years} onChange={(e) => setYears(Number(e.target.value))}>{[1, 2, 3].map((y) => <option key={y} value={y}>{y}년</option>)}</select></label>
          <button className="btn pri" disabled={(g.agency.ap < 1 && !rival && !sure) || g.agency.cash < cost} onClick={() => act((s) => propose(s, p.id, fee, years, extra))}>
            {renew ? '재계약 제안' : '계약 제안'} · 성공률 {Math.round(prob * 100)}%
          </button>
        </div>
      )}
      {!stop && !sure && <Factors list={recruitFactors(g, p, fee, years, extra)} />}
      {!stop && <p className="sub small">활동력 1 사용{cost ? `, 성사되면 영입 비용 ${won(cost)} 지출` : ''}. 현재 활동력 {g.agency.ap}, 자금 {won(g.agency.cash)}.</p>}
    </div>
  );
}
const Recruit = ({ p }: { p: Player }) => (p.status === '은퇴' ? <p className="sub">은퇴한 선수입니다.</p> : <Terms p={p} />);

/** 대학 2학년의 얼리 드래프트 신청과 취소 */
function Early({ p }: { p: Player }) {
  const g = useGame(), on = p.early === g.year, stop = earlyBlock(g, p);
  return <div className="row"><div className="grow"><b>얼리 드래프트{on && <span className="tag gold" style={{ marginLeft: 6 }}>신청함</span>}</b><div className="sub small">6월 1일부터 8월 31일까지 신청합니다. 활동력 1. {on ? '' : '지금 신청하면 '}예상 {expectText(expectAt(earlySeat(g, p)))}. 지명받지 못하면 학교에 남습니다.</div></div><button className={`btn sm ${on ? '' : 'pri'}`} disabled={!!stop} onClick={() => act((s) => toggleEarly(s, p.id))}>{stop ?? (on ? '신청 취소' : '신청하기')}</button></div>;
}

/** 졸업반 선수의 해외 직행. 누르면 협상만 열리고 계약은 따로 승인한다 */
function Direct({ p }: { p: Player }) {
  const g = useGame(), stop = directBlock(g, p);
  return <div className="row"><div className="grow"><b>해외 직행</b><div className="sub small">선수는 {landLine(g, p)}. 국내 드래프트 대신 미국·일본 하부리그 구단과 바로 계약합니다. 6월 1일부터 9월 12일까지 한 번 알아볼 수 있습니다. 활동력 2. 계약하지 않으면 드래프트에 그대로 나갑니다.</div></div><button className="btn sm" disabled={!!stop} onClick={() => { if (act((s) => openDirect(s, p.id))?.ok) go('nego'); }}>{stop ?? '제안 알아보기'}</button></div>;
}

function Manage({ p, ask }: { p: Player; ask: (a: Ask) => void }) {
  const g = useGame();
  const kind = availableKind(g, p);
  const neg = activeNeg(g, p.id);
  const post = p.status === '프로' && p.nationality === '대한민국' && p.contract ? postingBlock(g, p) : undefined, first = landOrder(g, p).find((k) => k !== 'KR') === 'JP' ? 'JPL' as const : 'AMB' as const, [to, setTo] = useState<'AMB' | 'JPL'>(first);
  const wait = meetBlock(g, p);
  return (
    <>
      <div className="row" style={{ gap: 24 }}>
        <div className="grow" style={{ minWidth: 200 }}><div className="row"><span className="sub">신뢰도</span><b className="num">{Math.round(p.trust)}</b><span className="sub small">{trustLevel(Math.round(p.trust))}</span></div><div className="bar"><i style={{ width: `${p.trust}%`, background: p.trust >= 65 ? 'var(--good)' : p.trust < 35 ? 'var(--bad)' : 'var(--gold)' }} /></div></div>
        <div><span className="sub small">에이전트 계약 (우리 회사)</span><br />수수료 {p.agent!.fee}% · {fmtDate(p.agent!.end)}까지</div>
        {p.nationality === '대한민국' && (p.status === '프로' || p.status === '무소속') && <div><span className="sub small">구단 계약</span><br />{p.contract && p.status === '프로' ? <>{contractName(p.contract)} · {p.contract.endYear}년까지</> : '없음'}</div>}
      </div>
      {p.nationality === '대한민국' && (p.status === '프로' || p.status === '무소속') && <p className="sub small">{holdText(g, p)}</p>}
      {(neg || kind) && <div className="warn row"><span className="grow">{neg ? `${negoName(neg, p)} 계약 협상이 진행 중입니다.` : `지금 ${kindName(kind!.kind, p)} 계약 협상을 시작할 수 있습니다.`}</span>
        <button className="btn pri sm" onClick={() => { const r = neg ?? act((s) => openNegotiation(s, p.id)); if (r && typeof r !== 'string') go('nego'); }}>{neg ? '협상 화면으로' : '제안 받기'}</button></div>}
      <HomeDesk p={p} />
      {jobless(p) && <Rehire p={p} ask={ask} />}
      <TermSheet p={p} />
      <ClubDesk p={p} ask={ask} />
      {sophomore(p) && !g.done[`draft:${g.year}`] && <Early p={p} />}
      {graduating(p) && !g.done[`draft:${g.year}`] && !neg && <Direct p={p} />}
      {eligible(p, g.year) && !g.done[`draft:${g.year}`] && <div className="row"><div className="grow"><b>드래프트 구단 추천</b><div className="sub small">8월 1일부터 드래프트 전날까지 구단 세 곳에 선수를 소개합니다. 활동력 1</div></div><RecoButton p={p} /></div>}
      <div className="row"><div className="grow"><b>면담</b><div className="sub small">신뢰도가 오르고, 첫 면담에서 희망 구단을 알 수 있습니다. 이미 신뢰가 두터우면 조금만 오릅니다. 활동력 1</div></div><button className="btn sm" disabled={!!wait} onClick={() => act((s) => meet(s, p.id))}>{wait ?? '면담하기'}</button></div>
      {!wait && <div className="row"><div className="grow"><JobMark k={originOf(g)} /> <b>{JOB_MEET[originOf(g)].label}</b><div className="sub small">{JOB_MEET[originOf(g)].hint}. 활동력 1</div></div><button className="btn sm" onClick={() => act((s) => meet(s, p.id, true))}>이 방법으로 면담</button></div>}
      <p className="sub small">훈련과 출전은 구단이, 일상적인 선수 관리와 광고 영업은 에이전시가 자동으로 처리합니다. 광고 제안이 오면 에이전시 화면에서 승인하세요.</p>
      {post !== undefined && neg?.kind !== '해외' && <div><h3 style={{ marginBottom: 4 }}>해외 진출</h3>
        <p className="sub small">{abroadShut(g, p) ? '지금은 국내 구단의 제안만 받습니다. 유망 에이전시로 성장하면 해외 구단의 관심과 제안이 열립니다.' : outlook(g, p).map((o) => `${o.name} 1군 관심 구단 ${o.clubs}곳`).join(' · ')}</p>
        {!abroadShut(g, p) && <div className="row yrs" role="group" aria-label="포스팅 리그" style={{ marginTop: 6 }}>{(['AMB', 'JPL'] as const).map((k) => <button key={k} type="button" className={`btn sm ${to === k ? 'pri' : ''}`} aria-pressed={to === k} onClick={() => setTo(k)}>{LEAGUES[k].name} ({LEAGUES[k].country}){k === first && ' · 선수 희망'}</button>)}</div>}
        <div className="row" style={{ marginTop: 6 }}><div className="grow"><b>포스팅 신청</b><div className="sub small">활동력 2 · 구단이 동의하면 {POSTING_DAYS}일간 고른 리그의 구단과 협상합니다. 공시를 본 구단은 평소보다 더 자세히 살펴봅니다. 1년에 한 번 신청할 수 있습니다. 1군 제안이 없으면 하부리그 계약을 제안받기도 하며, 그곳에서 잘하면 1군에 오르고 부진하면 내려갑니다.</div></div>
          <button className="btn sm" disabled={!!post} onClick={() => ask({ title: `${p.name}의 ${LEAGUES[to].name} 포스팅을 신청할까요?`, body: `${LEAGUES[to].country} 구단에만 공시됩니다.${to === first ? '' : ' 선수가 더 바라는 리그가 아니라 신뢰도가 조금 내려갑니다.'} 진행 중인 국내 협상은 중단됩니다. 기한 안에 해외 구단과 계약하지 못하면 현 구단에 남습니다.`, yes: '포스팅 신청', run: () => { act((s) => requestPosting(s, p.id, to)); } })}>{post ?? `신청 · 구단 동의 ${Math.round(postingChance(g, p) * 100)}%`}</button></div></div>}
      <FaApply p={p} ask={ask} />
      <LongDeal p={p} go={() => go('nego')} />
      {p.rel?.want && <div className="row"><div className="grow"><b>이적 추진</b> <span className="tag bad">이적 희망</span><div className="sub small">{mood(g, p)?.text} 상담에서 트레이드 요청, 불만 해결, 설득 가운데 고릅니다. 이적은 상대 구단이 나타난 뒤 다시 승인해야 이뤄집니다.</div></div><button className="btn sm" disabled={!!transferBlock(g, p)} onClick={() => act((s) => openTransfer(s, p.id))}>{transferBlock(g, p) ?? '이적 상담'}</button></div>}
      <Duty p={p} ask={ask} />
      <AidDesk p={p} />
      <Ads p={p} ask={ask} />
      <Studio p={p} ask={ask} />
      <div><h3 style={{ marginBottom: 8 }}>에이전트 재계약</h3><Terms key={p.agent!.end} p={p} renew /></div>
      <div className="row">
        <label className="btn sm" style={{ position: 'relative' }}>사진 등록<input className="sr" type="file" accept="image/*" onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = '';
          if (!f) return;
          try { const url = await shrinkPhoto(f); act((s) => { s.players[p.id].photo = url; }); toast('사진을 등록했습니다.', 'ok'); } catch (err) { toast((err as Error).message, 'bad'); }
        }} /></label>
        {p.photo && <button className="btn sm" onClick={() => act((s) => { delete s.players[p.id].photo; })}>사진 삭제</button>}
        <span className="grow" />
        <button className="btn sm danger" onClick={() => ask({ title: `${josa(p.name, '과/와')}의 계약을 해지할까요?`, body: `되돌릴 수 없습니다. ${breakFee(g, p) ? `선수에게 위약금 ${won(breakFee(g, p))}을 지금 지급합니다. ` : ''}명성이 1 떨어지고 다른 선수들의 신뢰도도 내려갑니다.`, yes: '계약 해지', danger: true, run: () => act((s) => terminate(s, p.id)) })}>에이전트 계약 해지</button>
      </div>
    </>
  );
}
