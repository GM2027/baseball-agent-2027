/** 발표 연출: 국가대표 발탁, 국제대회 우승, 해외 진출. 화면만 보여 주고 계약, 재정, 날짜는 바꾸지 않는다 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type { CupKey } from '../engine/types';
import { cupDef, KR } from '../engine/intl';
import { leagueOf } from '../engine/data/overseas';
import { farmTitle } from '../engine/data/farm';
import { TEAM, clubLogo, teamName } from '../engine/data/teams';
import { ageOf, won } from '../engine/util';
import { hasCrest } from './Crest';
import { Flag, Nation } from './Flag';
import { KIT_NECK } from './fits';
import { gameKit, natColor, natKit } from './nation';
import { Logo, PLink } from './parts';
import { Portrait } from './Portrait';
import { play, type Sfx } from './sound';
import { useGame } from './store';

export type Shot = 'tunnel' | 'win' | 'photo' | 'park' | 'dome' | 'press';
/** 연출 길이. 이 시간이 지나거나 건너뛰면 마지막 장면에서 멈춘다 */
const LONG = 4200;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function Show({ bg, kind, label, color, children, next, done, sfx }: { bg: Shot; kind: string; label: string; color: [string, string]; children: ReactNode; next: string; done: () => void; sfx?: Sfx }) {
  const [end, setEnd] = useState(still);
  useEffect(() => { if (end) return; const t = setTimeout(() => setEnd(true), LONG); return () => clearTimeout(t); }, [end]);
  useEffect(() => { if (!sfx) return; const t = setTimeout(() => play(sfx), 500); return () => clearTimeout(t); }, [sfx]);
  return <dialog ref={(d) => { if (d && !d.open) d.showModal(); }} className="nts" data-kind={kind} data-end={end} style={{ '--n1': color[0], '--n2': color[1] } as CSSProperties} aria-label={label} onCancel={(e) => { e.preventDefault(); if (end) done(); else setEnd(true); }}>
    <img className="nts-bg" src={`${import.meta.env.BASE_URL}scene/${bg}.webp`} alt="" decoding="async" /><i className="nts-dim" /><i className="nts-light" />
    {kind === 'champ' && <span className="nts-conf" aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 8) * 0.45}s` }} />)}</span>}
    <div className="nts-body">{children}</div>
    <div className="nts-btn">{end ? <button className="btn pri big" autoFocus onClick={done}>{next}</button> : <button className="btn" onClick={() => setEnd(true)}>건너뛰기</button>}</div></dialog>;
}

/** 국가대표 발탁. id는 대회|연도|선수들|대체 발탁 */
export function CallUp({ id, done }: { id: string; done: () => void }) {
  const g = useGame(), [k, y, ids, sub] = id.split('|'), d = cupDef({ k: (k || undefined) as CupKey | undefined }), l = ids.split(',').flatMap((x) => g.players[x] ?? []), p = l[0];
  useEffect(() => { if (!p) done(); }, [p, done]);
  if (!p) return null;
  const club = p.teamId ?? p.overseas;
  return <Show bg="tunnel" kind="call" label="국가대표 발탁" color={natColor(p.nationality)} next="확인" done={done} sfx="award">
    <div className="nts-flag"><Flag n={KR} w={132} /></div>
    <div className="nts-face"><Portrait p={p} size={230} wear={natKit(p.nationality)} /></div>
    <p className="nts-en">NATIONAL TEAM CALL-UP</p>
    <h2>{p.name}</h2>
    <p className="nts-club">{p.pos} <span>{club ? <><Logo id={club} size={24} />{teamName(club)}</> : p.school?.name ?? ''}</span></p>
    <p className="nts-main">{y} {d.name} {sub ? '대체 발탁' : '국가대표 발탁 확정'}</p>
    {l.length > 1 && <p className="nts-with">함께 뽑힌 우리 선수 {l.slice(1, 7).map((x) => <span key={x.id}><Portrait p={x} size={34} wear={natKit(x.nationality)} />{x.name}</span>)}{l.length > 7 && <span>외 {l.length - 7}명</span>}</p>}
  </Show>;
}

/** 국제대회 우승: 트로피 화면 다음에 기념사진 화면 */
export function Champion({ id, done }: { id: string; done: () => void }) {
  const g = useGame(), [k, y] = id.split('|'), [page, setPage] = useState(0), t = g.intl?.find((x) => (x.k ?? '') === k && x.y === Number(y));
  useEffect(() => { if (!t?.win) done(); }, [t, done]);
  if (!t?.win) return null;
  const d = cupDef(t), f = t.games.at(-1)!, mine = t.team.filter((x) => g.players[x.pid]?.agencyId === 'me'), home = f.a === t.win, wear = gameKit(t.win, home), gold: [string, string] = ['#d9b566', natColor(t.win)[0]];
  if (page) return <Show key="photo" bg="photo" kind="photo" label="우승 기념사진" color={gold} next="확인" done={done}>
    <p className="nts-en">{t.y} {d.name}</p><h2>{t.win} {d.medal ? '금메달' : '우승'}</h2>
    <p className="nts-names">{t.team.map((x) => <span key={x.pid} data-mine={mine.includes(x)}>{g.players[x.pid] ? <PLink p={g.players[x.pid]} /> : x.name}</span>)}</p>
    <p className="nts-note">사진 속 인물은 가상 선수단입니다. 실제 참가 선수는 위 명단과 같습니다.</p></Show>;
  return <Show key="win" bg="win" kind="champ" label="국제대회 우승" color={gold} next="기념사진 보기" done={() => setPage(1)}>
    <p className="nts-en big">WORLD CHAMPIONS</p>
    <div className="nts-nat"><Flag n={t.win} w={72} /><div><h2>{t.win}</h2><p>{t.y} {d.name} {d.medal ? '금메달' : '우승'}</p></div></div>
    <p className="nts-score"><span>결승</span><Nation n={t.win} /><b className="num">{Math.max(f.as, f.bs)}:{Math.min(f.as, f.bs)}</b><Nation n={t.lose!} /></p>
    {!!mine.length && <ul className="nts-men">{mine.slice(0, 4).map((x) => { const p = g.players[x.pid]; return <li key={x.pid}><Portrait p={p} size={52} wear={wear} /><div><b>{x.name}</b> <span>{x.pos}</span>{t.mvp === x.pid && <span className="tag gold">대회 MVP</span>}{t.free?.includes(x.pid) && <span className="tag gold">병역 특례</span>}<p>{x.t}</p></div></li>; })}{mine.length > 4 && <li>그 밖에 우리 선수 {mine.length - 4}명도 함께 뛰었습니다.</li>}</ul>}
  </Show>;
}

const shown = (id: string) => !!TEAM[id] || !!clubLogo(id) || hasCrest(id) || !!leagueOf(id);
/** 산하 구단처럼 로고가 없으면 1군 구단의 로고를 쓴다 */
const markOf = (id: string, main?: string | null) => (shown(id) || !main ? id : main);
/** 해외 진출: 발표 화면 다음에 기자회견장에서 계약 내용을 보여 준다. id는 queueScene과 같다 */
export function Signing({ id, done }: { id: string; done: () => void }) {
  const g = useGame(), [pid, team, years, total, from, , fee = '0', trust = '0', rep = '0', bonus = '0', salary = '0'] = id.split('|'), [page, setPage] = useState(0), p = g.players[pid], L = leagueOf(team) ?? leagueOf(p?.overseas);
  useEffect(() => { if (!p) done(); }, [p, done]);
  if (!p) return null;
  const bg: Shot = L?.country === '미국' ? 'park' : L?.country === '일본' ? 'dome' : 'press', wear = KIT_NECK[team] ? team : undefined, was = from && from !== team && shown(from) ? from : '', at = p.minor?.at, mark = markOf(team, p.overseas), school = p.past?.at(-1)?.name, sign = (x: string) => `${Number(x) > 0 ? '+' : ''}${x}`;
  const color: [string, string] = ['#d9b566', L ? natColor(L.country)[0] : '#35496a'], col = `${years}년`;
  const rows: [string, string][] = [['계약 기간', col], ['계약 총액', won(Number(total))], ...(Number(bonus) > 0 ? [['계약금', won(Number(bonus))] as [string, string]] : []), ...(Number(salary) > 0 ? [['연봉', won(Number(salary))] as [string, string]] : []), ...(Number(fee) > 0 ? [['오늘 받은 수수료', won(Number(fee))] as [string, string]] : []), ...(Number(trust) ? [['선수 신뢰도', sign(trust)] as [string, string]] : []), ...(Number(rep) ? [['명성', sign(rep)] as [string, string]] : [])];
  if (page) return <Show key="press" bg="press" kind="press" label="해외 진출 기자회견" color={color} next="확인" done={done}>
    <div className="nts-man"><Portrait p={p} size={110} wear={wear} /><div><p className="nts-en">계약 발표</p><h2>{p.name}</h2><p className="nts-club"><span><Logo id={mark} size={26} />{teamName(team)}</span></p></div></div>
    <dl className="nts-kv">{rows.map(([a, b]) => <div key={a}><dt>{a}</dt><dd className="num">{b}</dd></div>)}</dl>
    <p className="nts-note">{g.agency.name}, {g.agent.name} 에이전트가 협상을 맡았습니다.</p></Show>;
  return <Show key="sign" bg={bg} kind="sign" label="해외 진출 발표" color={color} next="계약 내용 보기" done={() => setPage(1)} sfx="award">
    <p className="nts-en big">OFFICIAL SIGNING</p>
    <div className="nts-pair"><div className="nts-face"><Portrait p={p} size={230} wear={wear} /></div><div className="nts-logo">{was && <span className="old"><Logo id={was} size={128} /></span>}<span className="new"><Logo id={mark} size={128} /></span></div></div>
    <h2>{p.name}</h2>
    <p className="nts-club">{p.pos}, {ageOf(g, p)}세 <span>{was ? `${teamName(was)} → ` : !from && school ? `${school} → ` : ''}{teamName(team)}</span></p>
    <p className="nts-main">{L && <><Flag n={L.country} w={27} /> {L.name}{at ? ` ${farmTitle(at)}` : ''} 진출</>}</p>
    <p className="nts-sum num">{col}, 총액 {won(Number(total))}</p>
  </Show>;
}
